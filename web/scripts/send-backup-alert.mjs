#!/usr/bin/env node
// Sends a failure alert for the daily MongoDB backup workflow.
//
// Used by .github/workflows/backup-mongo.yml when the backup job fails or is
// cancelled. The message carries only the workflow name, repository, status and
// run link. It never includes log output, secrets, or database details.
//
// Environment:
//   RESEND_API_KEY     Resend key. Without it the script prints a warning and
//                      exits 0; GitHub's own failure email remains the fallback.
//   BACKUP_ALERT_FROM  Verified sender. Default: noreply@emberandwick.cv
//   BACKUP_ALERT_TO    Recipient. Default: contactemberandwick@gmail.com
//   RUN_URL            Link to the failed workflow run.
//   RUN_STATUS         Job status (failure, cancelled).
//   REPOSITORY         GitHub repository name.
//   WORKFLOW           Workflow name.
//   EMAIL_API_BASE     Optional Resend-compatible gateway (for local testing).

const DEFAULT_FROM = "noreply@emberandwick.cv";
const DEFAULT_TO = "contactemberandwick@gmail.com";

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function clean(value) {
  return typeof value === "string" ? value.trim() : "";
}

async function main() {
  const apiKey = clean(process.env.RESEND_API_KEY);
  if (!apiKey) {
    console.log(
      "::warning::RESEND_API_KEY is not set in the repository secrets. The failure alert email was not sent; rely on GitHub's failure notification.",
    );
    return;
  }

  const from = clean(process.env.BACKUP_ALERT_FROM) || DEFAULT_FROM;
  const to = clean(process.env.BACKUP_ALERT_TO) || DEFAULT_TO;
  const runUrl = clean(process.env.RUN_URL);
  const status = clean(process.env.RUN_STATUS) || "failure";
  const repository = clean(process.env.REPOSITORY) || "ember-and-wick";
  const workflow = clean(process.env.WORKFLOW) || "Daily encrypted MongoDB backup";
  const base = (clean(process.env.EMAIL_API_BASE) || "https://api.resend.com").replace(/\/$/, "");

  const subject = `[Ember & Wick] Daily database backup ${status}`;
  const lines = [
    `The daily encrypted MongoDB backup did not complete (${status}).`,
    "",
    `Workflow: ${workflow}`,
    `Repository: ${repository}`,
    `Status: ${status}`,
    runUrl ? `Open the run: ${runUrl}` : "Open the repository's Actions tab to see the run.",
    "",
    "Check the run log first. Then check the repository secrets MONGODB_URI and BACKUP_PASSPHRASE, and that the Atlas cluster is reachable.",
    "",
    "No backup was published from this run if the backup or upload step failed.",
  ];
  const text = lines.join("\n");
  const html = `<div style="font-family:Helvetica,Arial,sans-serif;color:#1b1917;line-height:1.6">
  <p>The daily encrypted MongoDB backup did not complete (<strong>${escapeHtml(status)}</strong>).</p>
  <p><strong>Workflow:</strong> ${escapeHtml(workflow)}<br>
  <strong>Repository:</strong> ${escapeHtml(repository)}<br>
  <strong>Status:</strong> ${escapeHtml(status)}</p>
  <p>${runUrl ? `<a href="${escapeHtml(runUrl)}">Open the failed run</a>` : "Open the repository Actions tab to see the run."}</p>
  <p>Check the run log first. Then check the repository secrets <code>MONGODB_URI</code> and <code>BACKUP_PASSPHRASE</code>, and that the Atlas cluster is reachable.</p>
  <p>No backup was published from this run if the backup or upload step failed.</p>
</div>`;

  const response = await fetch(`${base}/emails`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ from, to: [to], subject, text, html }),
  });

  if (!response.ok) {
    const detail = (await response.text().catch(() => "")).slice(0, 300);
    console.error(`Backup alert email failed: HTTP ${response.status} ${detail}`);
    process.exitCode = 1;
    return;
  }
  console.log("Backup alert email sent.");
}

main().catch((error) => {
  console.error("Backup alert email failed:", error instanceof Error ? error.message : "unknown error");
  process.exitCode = 1;
});
