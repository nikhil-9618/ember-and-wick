# Email domain setup: Resend + GoDaddy DNS

This guide connects a domain you own to Resend, so the store can send sign-up
and password-reset codes from that domain. Do the steps in order. Replace
`yourdomain.com` with your real domain everywhere.

The current store sender is `noreply@emberandwick.com`. That domain is not
verified at Resend today, so every code send fails with HTTP 403. This guide
fixes that.

---

## Step 1 — Add the domain in Resend

1. Open <https://resend.com/domains> and sign in.
2. Click **Add Domain**.
3. Type the domain, for example `yourdomain.com`. Do not add `www` or `@`.
4. Pick the region closest to your users. For India, `us-east-1` is fine.
5. Click **Add**.

Resend now shows a list of DNS records for that domain. Keep this tab open. You
need the exact values from it, especially the DKIM value.

You normally see these records:

| Purpose | Type | Name (host) | Value | Priority |
| --- | --- | --- | --- | --- |
| Bounce mail (MX) | MX | `send` | `feedback-smtp.us-east-1.amazonses.com` | 10 |
| SPF | TXT | `send` | `v=spf1 include:amazonses.com ~all` | — |
| DKIM | TXT | `resend._domainkey` | long `p=...` value from Resend | — |
| Return path (optional) | CNAME | `rsend` | target from Resend | — |

The MX target depends on the region you picked. Copy the target that Resend
shows, not the one in this table, if the region is not `us-east-1`.

**Copy the DKIM value from Resend.** Nobody else can give it to you. It belongs
to your domain and your Resend account.

---

## Step 2 — Add the records in GoDaddy

1. Sign in at <https://account.godaddy.com/products>.
2. Find the domain and click **DNS** (or **Manage DNS**).
3. Check that the nameservers are `ns17.domaincontrol.com` and
   `ns18.domaincontrol.com`. If they are, GoDaddy hosts the DNS and you can add
   records here. If they point to another company, add the records there
   instead.
4. Click **Add New Record** once for each row below.

Enter these values. GoDaddy adds the domain name itself, so the **Name** field
holds only the part before the domain.

| # | Type | Name | Value | TTL |
| --- | --- | --- | --- | --- |
| 1 | MX | `send` | `feedback-smtp.us-east-1.amazonses.com` (priority `10`) | 1 hour |
| 2 | TXT | `send` | `v=spf1 include:amazonses.com ~all` | 1 hour |
| 3 | TXT | `resend._domainkey` | `p=MIGfMA0...` — the full DKIM value from Resend | 1 hour |
| 4 | CNAME | `rsend` | value from the Resend page | 1 hour |

Notes:

- Do not change the name server settings.
- Do not delete the existing MX records for your normal inbox. The new MX record
  is on the `send` subdomain only, so it does not touch your mail.
- If you already have a TXT record on `send`, edit it instead of adding a second
  one.
- Paste the DKIM value as one line. Do not add quotes and do not add spaces.

---

## Step 3 — Check the records

DNS changes usually show up in 10 to 60 minutes. Check before you press Verify.

On macOS or Linux:

```bash
dig +short MX send.yourdomain.com
dig +short TXT send.yourdomain.com
dig +short TXT resend._domainkey.yourdomain.com
dig +short CNAME rsend.yourdomain.com
```

On Windows:

```bat
nslookup -type=MX send.yourdomain.com
nslookup -type=TXT send.yourdomain.com
nslookup -type=TXT resend._domainkey.yourdomain.com
nslookup -type=CNAME rsend.yourdomain.com
```

You want the MX target, the SPF string and the `p=` value back. An empty answer
means the record is missing or still propagating. Wait and check again.

---

## Step 4 — Verify in Resend

1. Go back to <https://resend.com/domains>.
2. Open the domain and click **Verify**.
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
| `OTP_FROM_EMAIL` | `noreply@yourdomain.com` |

`OTP_FROM_EMAIL` must be on the domain you just verified. A Gmail address does
not work with Resend. Then redeploy, because Next.js reads these variables at
build and start time.

---

## Step 6 — Test sign-up

1. Open the store and sign up with a real inbox you can read.
2. You must get HTTP 202 from `POST /api/v1/auth/register` and an email with a
   6-digit code.
3. Enter the code. You must get HTTP 201 and a session cookie.
4. If the admin panel at `/admin/settings` still shows an email problem, read the
   `provider` line there: it gives the exact provider error and time.

---

## If it still fails

| Symptom | Cause | Fix |
| --- | --- | --- |
| Resend shows "domain is not verified" (HTTP 403) | Records missing or wrong | Redo steps 2 and 3, then Verify again |
| DKIM record fails | Value cut short or line-wrapped | Copy the full `p=` value again |
| Email goes to spam | DMARC missing | Add a TXT record on `_dmarc` with `v=DMARC1; p=none; rua=mailto:you@yourdomain.com` |
| 502 `email_error` on sign-up | Provider key wrong or sender not on the verified domain | Check `RESEND_API_KEY` and `OTP_FROM_EMAIL`, then redeploy |
