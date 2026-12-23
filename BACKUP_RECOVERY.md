# Database Backup and Recovery

Applies to the live MongoDB database used by `https://www.emberandwick.cv`.
Tools: `web/scripts/backup-mongo.mjs` and `web/scripts/backup-lib.mjs`.
The restore path is covered by an automated test (`web/src/lib/backup.test.ts`).

## Targets

| Item | Target |
| --- | --- |
| Backup frequency | Daily after the last order of the day; before every deploy that changes data |
| Recovery Point Objective (RPO) | 24 hours with daily backups; near zero if Atlas continuous backup is enabled |
| Recovery Time Objective (RTO) | Under 30 minutes for a full restore |
| Retention | 30 daily copies, 12 weekly copies, 6 monthly copies (owner policy) |
| Storage | Encrypted file outside the repository and outside the Vercel project. Never in a public folder |

## What the tool does

- Reads every collection through the MongoDB driver.
- Serialises documents with MongoDB Extended JSON, so types are preserved.
- Encrypts the payload with AES-256-GCM. The key comes from `BACKUP_PASSPHRASE`
  (minimum 12 characters) through scrypt with a random 16-byte salt.
- Writes the file with mode `0600`. The header and authentication tag detect
  changes or a wrong passphrase before any data is touched.
- `verify` decrypts the file and prints per-collection document counts without
  connecting to a database.
- `restore` decrypts and validates the file first. It then empties each
  collection present in the backup and inserts the saved documents. Existing
  indexes stay in place because collections are emptied, not dropped.
  A restore needs `--yes`; a wrong passphrase or damaged file stops before any
  write.

## Commands

Run from `web/` on a machine that can reach the database. Keep values out of
shell history where possible (for example, read them from a secret store).

```bash
# Make an encrypted backup
export MONGODB_URI='mongodb+srv://…'
export BACKUP_PASSPHRASE='…at least 12 characters…'
node scripts/backup-mongo.mjs backup backups/ew-2026-12-22.ewbk

# Check the file and print document counts (no database connection)
node scripts/backup-mongo.mjs verify backups/ew-2026-12-22.ewbk

# Restore (replaces current data in the collections in the backup)
node scripts/backup-mongo.mjs restore backups/ew-2026-12-22.ewbk --yes
```

Use `MONGODB_DB` to select the database when it is not named in the URI.

## Restore procedure

1. Stop writes: put the site in maintenance (or accept that new orders during the
   restore are lost). A restore is not a live migration.
2. Take a fresh backup of the current database, even if it is damaged, so the
   attempt can be reversed.
3. Run `verify` on the backup to restore. Confirm the timestamp and the document
   counts look correct.
4. Run `restore … --yes`.
5. Smoke test: `node scripts/smoke-prod.mjs https://www.emberandwick.cv`, then
   sign in at `/admin/login` and check the dashboard, orders, products and
   settings.
6. Confirm a new order can be placed and a password-reset email arrives.

## Tested restore

`npx vitest run src/lib/backup.test.ts` starts a real MongoDB replica set,
writes settings and a user document, creates an encrypted backup, checks that the
file does not contain the email in readable form, damages the live data, restores
the backup, and asserts the data and index state are back. It also checks that a
wrong passphrase, a flipped ciphertext byte, and a restore without confirmation
are refused.

## Scheduled backup

Production credentials are not readable from this build environment, so no
scheduled production backup has been verified. Recommended setup:

1. Enable **Cloud Backup** on the MongoDB Atlas cluster (continuous + daily
   snapshots). This gives the lowest RPO and needs no secret on a build server.
2. Add a daily CI job (GitHub Actions or similar) that runs the `backup` command
   above, stores the `.ewbk` file in encrypted private storage (for example an
   S3-compatible bucket with versioning and object lock), and deletes copies past
   the retention policy.
3. Keep `BACKUP_PASSPHRASE` in the CI secret store and in the owner's password
   manager. A backup without its passphrase cannot be restored.
4. Alert the owner when a backup job fails or the newest backup is older than 26
   hours.

## Failure notification

There is no backup-job monitor in the app. Atlas alerts (or the CI job's failure
notification) are the notification path. Configure an Atlas alert on "Backup
failed" and a CI failure email before relying on the schedule.
