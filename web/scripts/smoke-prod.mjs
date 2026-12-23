#!/usr/bin/env node
// Production smoke test. Read-only: it checks public endpoints, security headers
// and HTTPS without creating accounts, orders or other data.
//
//   node scripts/smoke-prod.mjs https://www.emberandwick.cv
//
// Exit code 0 means every check passed; 1 means at least one failed.

const base = (process.argv[2] ?? "https://www.emberandwick.cv").replace(/\/$/, "");
const checks = [];
let failed = 0;

function record(name, ok, detail) {
  checks.push({ name, ok, detail });
  if (!ok) failed += 1;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? ` — ${detail}` : ""}`);
}

async function timed(path) {
  const started = Date.now();
  let response;
  try {
    response = await fetch(`${base}${path}`, { redirect: "manual" });
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error), ms: Date.now() - started };
  }
  const text = await response.text().catch(() => "");
  return { response, text, ms: Date.now() - started };
}

const pages = ["/", "/shop", "/login", "/admin/login", "/privacy", "/terms", "/refund-policy", "/contact", "/faq"];
for (const path of pages) {
  const result = await timed(path);
  const ok = result.response?.status === 200 && result.text.length > 500;
  record(`GET ${path}`, ok, result.error ?? `${result.response.status}, ${result.text.length} bytes, ${result.ms} ms`);
}

const health = await timed("/api/v1/health");
let healthOk = false;
try {
  const body = JSON.parse(health.text);
  healthOk = health.response?.status === 200 && body.status === "ok";
} catch {
  // reported below
}
record("GET /api/v1/health", healthOk, health.error ?? `${health.response?.status}, ${health.ms} ms`);

const products = await timed("/api/v1/products");
let productCount = 0;
try {
  const body = JSON.parse(products.text);
  const list = body.items ?? body.products ?? body.data ?? [];
  productCount = Array.isArray(list) ? list.length : 0;
} catch {
  // reported below
}
record("GET /api/v1/products", products.response?.status === 200 && productCount > 0, `${productCount} products, ${products.ms} ms`);

const rootHead = await fetch(base, { method: "GET", redirect: "manual" });
const requiredHeaders = [
  "content-security-policy",
  "strict-transport-security",
  "x-content-type-options",
  "referrer-policy",
  "x-frame-options",
  "x-request-id",
];
for (const header of requiredHeaders) {
  record(`header ${header}`, Boolean(rootHead.headers.get(header)), rootHead.headers.get(header)?.slice(0, 80) ?? "missing");
}

const http = await fetch(base.replace(/^https:/, "http:") + "/", { redirect: "manual" }).catch(() => null);
record("HTTP redirects to HTTPS", Boolean(http && [301, 307, 308].includes(http.status) && /^https:/.test(http.headers.get("location") ?? "")), http ? `${http.status} → ${http.headers.get("location")}` : "request failed");

const webhook = await fetch(`${base}/api/v1/payments/webhook`, { method: "POST", body: "{}", headers: { "Content-Type": "application/json" } });
record("webhook rejects unsigned request", [401, 503].includes(webhook.status), `${webhook.status}`);

const adminProbe = await fetch(`${base}/api/v1/admin/stats`);
record("admin API rejects anonymous caller", adminProbe.status === 401, `${adminProbe.status}`);

const summary = { base, total: checks.length, failed, measuredAt: new Date().toISOString() };
console.log(JSON.stringify(summary));
process.exit(failed === 0 ? 0 : 1);
