# Database Backup and Recovery

Applies to the live MongoDB database used by `https://www.emberandwick.cv`.
Tools: `web/scripts/backup-mongo.mjs` and `web/scripts/backup-lib.mjs`.
Scheduled job: `.github/workflows/backup-mongo.yml` (GitHub Actions).
Failure alert: `web/scripts/send-backup-alert.mjs` (Resend email to the owner).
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
  through scrypt with a random 16-byte salt. The CLI accepts at least 12
  characters; the daily job requires at least 16 and recommends 32 random bytes.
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

## Daily encrypted backup job

`.github/workflows/backup-mongo.yml` runs every day at **20:30 UTC (02:00 India
time)** from `main`. It can also be started by hand.

What the job does:

1. Checks that `MONGODB_URI` and `BACKUP_PASSPHRASE` (at least 16 characters) are
   set.
2. Installs only production dependencies in `web/` with scripts disabled.
3. Runs `scripts/backup-mongo.mjs backup` to make `backups/ew-YYYY-MM-DD.ewbk`.
4. Runs `scripts/backup-mongo.mjs verify` on the new file. The job fails if the
   file is missing, damaged, or cannot be decrypted.
5. Uploads the encrypted file as the workflow artifact
   `mongo-backup-<run_id>` and keeps it for **90 days**.
6. On the first UTC day of each month (or on any manual run), copies the
   encrypted file to GitHub Release `backup-YYYY-MM` as `ew-YYYY-MM.ewbk`.
   Release assets have no 90-day expiry, so the monthly copy stays available.
7. If any step failed or the run was cancelled, runs
   `web/scripts/send-backup-alert.mjs` to email the owner through Resend.

Safety properties:

- The workflow starts only on `schedule` and `workflow_dispatch`. It has no
  `pull_request` trigger, so forks cannot read the secrets.
- The workflow level `permissions` is `contents: read`. The backup job gets
  `contents: write` only so it can create the monthly release. Checkout stores no
  git credentials (`persist-credentials: false`).
- Actions are pinned to full commit SHAs.
- The repository is public. The uploaded file and release asset are encrypted
  (AES-256-GCM with scrypt), so no readable customer or order data is stored.
  Collection names and document counts are written to temporary files and are
  **not** printed in the public log. Artifact downloads need a signed-in GitHub
  account with read access. Release assets on a public repository can be
  downloaded without sign-in, so keep `BACKUP_PASSPHRASE` strong and out of
  GitHub.
- The job holds `MONGODB_URI` and `BACKUP_PASSPHRASE` only in environment
  variables. It never prints them.
- The step limit is 10 minutes; the job limit is 20 minutes.

### Owner setup steps (do these once)

Production credentials are not readable from the build environment, so the
schedule is not live until the owner adds the secrets below. The workflow file
exists in the repository, but it will fail at "Check required secrets" until
then.

1. Open GitHub:
   `https://github.com/nikhil-9618/ember-and-wick/settings/secrets/actions`
2. Click **New repository secret** for each required row:

   | Secret name | Value | Notes |
   | --- | --- | --- |
   | `MONGODB_URI` | Production Atlas connection string (`mongodb+srv://…`) | Same value as the Vercel production `MONGODB_URI` |
   | `BACKUP_PASSPHRASE` | A new random passphrase, at least 16 characters | Make it with `openssl rand -base64 32`. Save it in the owner password manager. It is the only key that can decrypt backups. |
   | `RESEND_API_KEY` | Production Resend API key | Used only for failure alert emails. Same value as Vercel production. |

3. Optional secrets (defaults work without them):

   | Secret name | Default | When to change |
   | --- | --- | --- |
   | `MONGODB_DB` | Database name in the URI, else `emberandwick` | Set it only if the database name differs and is not in the URI |
   | `BACKUP_ALERT_FROM` | `noreply@emberandwick.cv` | Set it if the verified Resend sender changes |
   | `BACKUP_ALERT_TO` | `contactemberandwick@gmail.com` | Set it if owner alerts go to another inbox |

4. Run the first backup by hand: open **Actions** → **Daily encrypted MongoDB
   backup** → **Run workflow** → branch `main` → **Run workflow**. Wait for the
   green check (about 1–3 minutes on the first run).
5. Download the artifact from that run (signed-in GitHub account with read
   access): open the run → **Artifacts** → `mongo-backup-<run_id>`. Unzip it and
   keep the `.ewbk` file. The same manual run also creates or updates the monthly
   release `backup-YYYY-MM` under **Releases** with `ew-YYYY-MM.ewbk`.
6. Verify the downloaded file locally. This is also the restore rehearsal for
   the passphrase:

   ```bash
   cd web
   BACKUP_PASSPHRASE='the passphrase from step 2' \
     node scripts/backup-mongo.mjs verify backups/ew-2026-12-23.ewbk
   ```

   The command prints the backup time and document counts per collection. If it
   prints `ok: true`, the file and the passphrase match. Do **not** restore to
   production for this check.

7. Turn on GitHub failure notifications as a second alert path: GitHub avatar →
   **Settings** → **Notifications** → **Actions** → select **Send me email
   notifications for failed workflows only**. Keep the repository on your watch
   list.

### How failure alerts work

- If the backup, verify, or upload step fails (or the run is cancelled), the
  last step sends an email to `BACKUP_ALERT_TO`. The subject is
  `[Ember & Wick] Daily database backup failure`. The email contains the status,
  repository, workflow name, and a link to the run. It contains no log data,
  secrets, or database details.
- If `RESEND_API_KEY` is missing or Resend refuses the message, the run log shows
  a warning. GitHub's own failed-workflow email is still sent when step 7 is on.
- The job fails if no new backup is made, so a missed daily run becomes a failed
  run and an alert. A cancelled run also sends an alert.
- GitHub disables scheduled workflows after 60 days without repository activity.
  If the daily run stops appearing in **Actions**, open the workflow and enable
  the schedule again. Any normal repository change or manual run restores the
  activity clock.

### Retention and monthly copies

- GitHub keeps each daily encrypted artifact for 90 days. This gives at least 30
  daily copies.
- GitHub caps artifact retention at 90 days for a public repository, so the
  workflow also keeps one monthly copy as a release asset:
  - On the first UTC day of each month, the backup job copies the new encrypted
    file to GitHub Release `backup-YYYY-MM` with the asset name `ew-YYYY-MM.ewbk`.
    Manual runs refresh the current month's release too, so the monthly step can
    be tested at any time.
  - Release assets do not expire after 90 days. Keep the 6 most recent monthly
    releases per policy. Delete older releases in GitHub → **Releases** when you
    have more than 6 (or keep more if you prefer).
  - If the monthly release step fails, the same backup job fails and sends the
    owner failure email. Fix the failure, then run the workflow by hand to
    create or update the monthly release.
  - The repository is public, so a release asset can be downloaded without
    sign-in. Only the encrypted `.ewbk` file is stored there. Never store
    `BACKUP_PASSPHRASE` in the repository, release notes, or artifacts.
- Before every deploy that changes data, run the workflow by hand and download
  the artifact as an extra restore point.

### Restore from a scheduled artifact or monthly release

1. Get the file:
   - For a daily copy: open **Actions** → **Daily encrypted MongoDB backup** →
     select the date → download `mongo-backup-<run_id>` → unzip it.
   - For a monthly copy: open **Releases** → select `backup-YYYY-MM` → download
     `ew-YYYY-MM.ewbk`.
2. Copy the `.ewbk` file to `web/backups/` on a machine that can reach the
   database.
3. Run `verify` with `BACKUP_PASSPHRASE` (see step 6 above). Check the backup
   time and the document counts.
4. Follow the **Restore procedure** above (`restore … --yes`). Keep the current
   data backed up first.

## Atlas Cloud Backup

Atlas gives a second, independent copy that does not depend on GitHub. It has
**not been verified from this environment** because no Atlas login is available
here. The owner must check or enable it in Atlas:

1. Sign in at `https://cloud.mongodb.com` and select the Ember & Wick
   organization and project.
2. Open **Clusters** and find the production cluster. Check its tier label and
   the **Backup** status.
3. Use the row for the cluster tier:

   | Tier | What to do |
   | --- | --- |
   | **M10 or larger (Dedicated)** | Open **Edit Configuration** → **Additional Settings** → set **Turn on Cloud Backup** to **On** → **Apply Changes**. Or open the cluster's **Backup** page and turn it on there. |
   | **Flex** | Backups are automatic and cannot be disabled. Atlas takes one daily snapshot and keeps it for 8 days. The first snapshot starts 24 hours after cluster creation. Confirm the **Backup** page shows a recent successful snapshot. |
   | **M0 (Free)** | Backups are an optional paid subscription (about $0.10 per day, 4-day retention) in a limited preview. Open the **Backup** page or the project **Backups** section and click **Add daily backups** if Atlas shows the option. If the option is not shown, rely on the daily encrypted GitHub job, or move to Flex/M10. |

4. Confirm the first successful snapshot: open the cluster's **Backup** page and
   check that the latest snapshot shows a successful/completed state.
5. Turn on backup alerts: open **Project Alerts** (top-right **Alerts** icon →
   **Alerts** under the project) → **Alert Settings**. Find and edit or add these
   Cloud Backup conditions:
   - **Failed backup** (may show as **Backup failed** or **Backup job failed**)
   - **Backup schedule behind** (or **Snapshot overdue**)
   - **Fallback snapshot failed**
   For each one, add a notification method: **Email** → the owner inbox
   (`contactemberandwick@gmail.com`). Save the setting.
6. Check the same **Alert Settings** page after saving: the alert must appear
   with Email enabled. Atlas has no "send test" button for backup alerts; the
   first real failure is the test.

With Atlas Cloud Backup active, the daily GitHub job still runs as the
independent encrypted off-site copy with a tested restore path.

## Failure notification

There are two alert paths:

- **GitHub workflow:** the `Alert the owner about the failure` step emails the
  owner through Resend when the daily backup fails or is cancelled.
- **Atlas:** backup alert conditions send email to the owner when an Atlas
  snapshot fails or falls behind.

If either path is not configured, fix it before relying on the schedule. A
backup is only useful if someone hears about its failure.
