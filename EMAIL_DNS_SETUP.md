# Email domain setup: Resend + DNS (ola.cv, GoDaddy, Cloudflare)

This guide connects a domain you own to Resend, so the store can send sign-up
and password-reset codes from that domain. Replace `yourdomain.cv` with your
real domain everywhere.

The store today sends from `noreply@emberandwick.com`. That domain is not
verified at Resend, so every code send fails with HTTP 403. Do these steps with
the domain you actually own.

---

## Step 1 — Add the domain in Resend

1. Open <https://resend.com/domains> and sign in.
2. Click **Add Domain**.
3. Type the domain, for example `yourdomain.cv`. Do not add `www` or `@`.
4. Pick a region. For India, `us-east-1` is fine.
5. Click **Add**.
6. Open the **Records** tab. Keep this page open. It gives you the exact values,
   and the DKIM value exists only there.

Resend shows 3 or 4 records. Copy them exactly. What you see looks like this:

| Purpose | Type | Name | Value | Priority |
| --- | --- | --- | --- | --- |
| Bounce mail | MX | `send` | `feedback-smtp.us-east-1.amazonses.com` | 10 |
| SPF | TXT | `send` | `v=spf1 include:amazonses.com ~all` | — |
| DKIM | TXT | `resend._domainkey` | long `p=...` value from Resend | — |
| Return path | CNAME | `rsend` | target from Resend | — |

Two things can differ, so trust the Resend page over this table:

- The MX target depends on the region.
- Domains created after August 2026 may show **CNAME** records instead of the
  MX and TXT pair for sending. Add what Resend shows.

---

## Step 2 — Add the records in your DNS panel

Check who hosts your DNS first:

```bash
dig +short NS yourdomain.cv
```

- `ns1.ola.cv`, `ns2.ola.cv` or similar names: use section A.
- `*.domaincontrol.com`: use section B.
- `*.ns.cloudflare.com`: use section C.

### A. ola.cv (your case)

ola.cv hosts the DNS for your domain. Do not change the nameservers.

1. Sign in at <https://ola.cv/login>.
2. Open **Domains** in the left menu, then click your domain.
3. Open the **DNS** tab (DNS records / Manage DNS).
4. Click **Add record** once per row from Step 1.

Fields to fill:

| Field | What to enter |
| --- | --- |
| Type | `MX`, `TXT` or `CNAME` as shown in the table |
| Name | `send`, `resend._domainkey`, or `rsend` |
| Value / Content | the value from the Resend page |
| Priority | `10` for the MX record only. Leave empty for TXT and CNAME |
| TTL | `3600` (one hour). ola.cv accepts 60 to 86400 |

Notes for ola.cv:

- The **Name** field usually takes the short form: `send`, not
  `send.yourdomain.cv`. If the record does not resolve after 30 minutes, edit it
  and try the full form `send.yourdomain.cv`.
- Paste the DKIM value as one line. No quotes, no spaces, no line breaks.
- Do not delete the records that serve your website. Only add the new ones.
- API alternative: ola.cv has an API at <https://docs.ola.cv/api/dns-records>.
  Create records with `POST /api/v1/zones/:id/records` and a bearer token.

### B. GoDaddy

1. Sign in at <https://account.godaddy.com/products>.
2. Find the domain and click **DNS**.
3. Click **Add New Record** once per row. The **Name** field holds only the part
   before the domain, for example `send`.
4. Set TTL to 1 hour for each record.
5. Leave the nameservers (`ns17/ns18.domaincontrol.com`) and your normal MX
   records alone.

### C. Cloudflare

1. Open the domain in <https://dash.cloudflare.com>.
2. Go to **DNS** → **Records** → **Add record**.
3. Add each row from Step 1. The names are the same short forms.
4. Set the CNAME to **DNS only** (grey cloud), not Proxied.

---

## Step 3 — Check the records

Wait 10 to 60 minutes, then check from a terminal:

```bash
dig +short MX send.yourdomain.cv
dig +short TXT send.yourdomain.cv
dig +short TXT resend._domainkey.yourdomain.cv
dig +short CNAME rsend.yourdomain.cv
```

On Windows use `nslookup -type=TXT resend._domainkey.yourdomain.cv` and the same
for the other three.

You want the MX target, the SPF string and the `p=` value back. An empty answer
means the record is missing or still spreading. Wait and check again.

---

## Step 4 — Verify in Resend

1. Go back to <https://resend.com/domains> and open your domain.
2. Click **Verify**.
3. All records must show as verified. DKIM and SPF are the important ones.
4. If a record fails, compare it with the Resend page character by character. A
   cut-off DKIM value is the most common mistake.

---

## Step 5 — Point the store at the verified domain

Set these in Vercel: project → **Settings** → **Environment Variables**
(Production).

| Variable | Value |
| --- | --- |
| `RESEND_API_KEY` | your Resend API key (`re_...`) |
| `EMAIL_PROVIDER` | `resend` |
| `OTP_FROM_EMAIL` | `noreply@yourdomain.cv` |

`OTP_FROM_EMAIL` must be on the verified domain. A Gmail address does not work
with Resend. Redeploy after you save the variables.

---

## Step 6 — Test sign-up

1. Sign up in the store with an inbox you can open.
2. You must get HTTP 202 from `POST /api/v1/auth/register` and an email with a
   6-digit code.
3. Enter the code. You must get HTTP 201 and a session cookie.
4. If `/admin/settings` still shows an email problem, read the `provider` line.
   It gives the provider error and the time.

A country domain like `.cv` is new to many inbox providers. If the code lands in
spam, test with Gmail and with Outlook, and add a DMARC record:

| Type | Name | Value |
| --- | --- | --- |
| TXT | `_dmarc` | `v=DMARC1; p=none; rua=mailto:you@yourdomain.cv` |

---

## If it still fails

| Symptom | Cause | Fix |
| --- | --- | --- |
| "domain is not verified" (HTTP 403) | Records missing or wrong | Redo Step 2 and Step 3, then Verify again |
| "This API key is not authorized to send emails from X" (HTTP 403) | `OTP_FROM_EMAIL` still points at the old domain X, but the key belongs to the account that verified another domain | Set `OTP_FROM_EMAIL` to `noreply@yourverifieddomain`, save, redeploy. Keep the key |
| DKIM record fails | Value cut short | Copy the full `p=` value again |
| Records do not resolve at all | Wrong name form or wrong DNS host | Check the nameservers, then try the full host name |
| 502 `email_error` on sign-up | Key wrong, or sender not on the verified domain | Check `RESEND_API_KEY` and `OTP_FROM_EMAIL`, then redeploy |
