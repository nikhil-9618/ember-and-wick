#!/usr/bin/env node
/**
 * Creates the store owner account, or turns an existing account into it.
 *
 *   MONGODB_URI=... MONGODB_DB=... OWNER_EMAIL=... OWNER_PASSWORD=... node scripts/set-owner.mjs
 *
 * The owner is a Super Admin, so one mailbox controls orders, refunds,
 * payments, products, offers and staff. Nothing else on the account changes:
 * the authenticator is still set up on the first staff sign-in.
 *
 * This is the operator path for the first account, when no Super Admin exists
 * yet to approve one in the panel. Run it only with the database URI, and never
 * commit the password.
 */
import { MongoClient } from "mongodb";

const encoder = new TextEncoder();
const ITERATIONS = 600_000;

const uri = process.env.MONGODB_URI;
const email = (process.env.OWNER_EMAIL ?? "").trim().toLowerCase();
const password = process.env.OWNER_PASSWORD ?? "";

if (!uri) {
  console.error("MONGODB_URI is required. Nothing was changed.");
  process.exit(1);
}
if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
  console.error("OWNER_EMAIL must be a valid email address. Nothing was changed.");
  process.exit(1);
}
if (password.length < 10 || !/[a-zA-Z]/.test(password) || !/\d/.test(password)) {
  console.error("OWNER_PASSWORD needs 10+ characters, with a letter and a number. Nothing was changed.");
  process.exit(1);
}

function base64Url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function hashPassword(value) {
  const salt = new Uint8Array(16);
  crypto.getRandomValues(salt);
  const key = await crypto.subtle.importKey("raw", encoder.encode(value), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt, iterations: ITERATIONS, hash: "SHA-256" },
    key,
    256,
  );
  return `pbkdf2$sha256$${ITERATIONS}$${base64Url(salt)}$${base64Url(new Uint8Array(bits))}`;
}

function newId() {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  return `usr_${base64Url(bytes)}`;
}

const client = new MongoClient(uri);
try {
  await client.connect();
  const db = client.db(process.env.MONGODB_DB || undefined);
  const users = db.collection("users");
  const now = new Date().toISOString();
  const passwordHash = await hashPassword(password);

  const existing = await users.findOne({ email });
  if (existing) {
    await users.updateOne(
      { _id: existing._id },
      {
        $set: {
          password_hash: passwordHash,
          role: "super_admin",
          email_verified_at: now,
          updated_at: now,
        },
      },
    );
    // A password change ends every open session, the same rule the panel uses.
    await db.collection("sessions").updateMany(
      { user_id: existing._id, revoked_at: null },
      { $set: { revoked_at: now } },
    );
    // An open Super Admin request for this address is now settled.
    await db.collection("staff_grants").updateMany(
      { email, status: "pending" },
      { $set: { status: "approved", decided_at: now } },
    );
    console.log(`${email} is now the owner (Super Admin). Existing sessions ended.`);
  } else {
    const id = newId();
    await users.insertOne({
      _id: id,
      email,
      password_hash: passwordHash,
      name: "Ember & Wick Owner",
      phone: null,
      role: "super_admin",
      created_at: now,
      updated_at: now,
      email_verified_at: now,
    });
    console.log(`${email} is created as the owner (Super Admin).`);
  }

  console.log("Sign in at /admin/login, then add the authenticator key the page shows.");
  console.log("Delete OWNER_PASSWORD from your shell history when you are done.");
} finally {
  await client.close();
}
