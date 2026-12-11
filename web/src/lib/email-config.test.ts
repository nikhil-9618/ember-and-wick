import { describe, expect, it } from "vitest";
import {
  EMAIL_REJECTED_MESSAGE,
  EMAIL_UNAVAILABLE_MESSAGE,
  explainEmailFailure,
  senderAddressIssue,
  type EmailFailure,
} from "./services/email";

function failure(overrides: Partial<EmailFailure> = {}): EmailFailure {
  return {
    provider: "resend",
    status: 403,
    response: JSON.stringify({ message: "Something failed" }),
    from: "noreply@emberandwick.com",
    at: "2026-12-09T10:00:00.000Z",
    ...overrides,
  };
}

describe("senderAddressIssue", () => {
  it("accepts an address on a domain the store owns", () => {
    expect(senderAddressIssue("no-reply@emberandwick.com")).toBeNull();
    expect(senderAddressIssue("  orders@shop.emberandwick.com  ")).toBeNull();
  });

  it("accepts a verified mailbox sender, which Brevo sends from its own authenticated domain", () => {
    for (const address of [
      "applepandu.1love@gmail.com",
      "someone@yahoo.co.in",
      "studio@outlook.com",
      "shop@hotmail.com",
      "hello@icloud.com",
      "admin@rediffmail.com",
    ]) {
      expect(senderAddressIssue(address), address).toBeNull();
    }
  });

  it("accepts mailbox domains case-insensitively", () => {
    expect(senderAddressIssue("Shop@GMAIL.com")).toBeNull();
  });

  it("rejects malformed addresses", () => {
    expect(senderAddressIssue("no-reply")).toContain("not a valid email address");
    expect(senderAddressIssue("no-reply@localhost")).toContain("not a valid email address");
    expect(senderAddressIssue("")).toContain("not a valid email address");
  });
});

describe("explainEmailFailure", () => {
  const unverified = failure({
    response: JSON.stringify({
      statusCode: 403,
      message: "The emberandwick.com domain is not verified. Please, add and verify your domain on https://resend.com/domains",
    }),
  });

  it("names the unverified domain and the DNS step that fixes it", () => {
    const reason = explainEmailFailure(unverified);
    expect(reason.summary).toContain("emberandwick.com");
    expect(reason.summary).toContain("not verified");
    expect(reason.fix).toContain("Domains");
    expect(reason.fix).toContain("MX, TXT and CNAME");
    expect(reason.fix).toContain("OTP_FROM_EMAIL");
  });

  it("puts a sender on an unverified domain on OTP_FROM_EMAIL, not on the key", () => {
    const reason = explainEmailFailure(
      failure({
        status: 403,
        response: JSON.stringify({
          statusCode: 403,
          message: "This API key is not authorized to send emails from emberandwick.com",
        }),
      }),
    );
    expect(reason.summary).toContain("emberandwick.com");
    expect(reason.summary).toContain("not verified");
    expect(reason.fix).toContain("OTP_FROM_EMAIL");
    expect(reason.fix).toContain("redeploy");
    expect(reason.fix).not.toContain("Make a new key");
  });

  it("names the key variable when the provider rejects the API key", () => {
    const reason = explainEmailFailure(
      failure({ status: 401, response: JSON.stringify({ message: "API key is invalid" }) }),
    );
    expect(reason.summary).toContain("API key");
    expect(reason.fix).toContain("RESEND_API_KEY");
    expect(reason.fix).toContain("Vercel");
  });

  it("tells the operator to wait when the daily limit is reached", () => {
    const reason = explainEmailFailure(
      failure({ status: 429, response: JSON.stringify({ message: "Daily quota exceeded" }) }),
    );
    expect(reason.summary).toContain("limit");
    expect(reason.fix).toContain("EMAIL_PROVIDER");
  });

  it("reads a temporary outage as something to wait out, not a setting to change", () => {
    const reason = explainEmailFailure(failure({ status: 503, response: "upstream unavailable" }));
    expect(reason.summary).toContain("temporary");
    expect(reason.fix).toContain("Nothing to change");
  });

  it("points a refused sender at OTP_FROM_EMAIL", () => {
    const reason = explainEmailFailure(
      failure({ status: 422, response: JSON.stringify({ message: "Invalid from address" }) }),
    );
    expect(reason.fix).toContain("OTP_FROM_EMAIL");
  });

  it("still answers for a body that is not JSON", () => {
    const reason = explainEmailFailure(failure({ provider: "brevo", status: 400, response: "<html>bad</html>" }));
    expect(reason.summary.length).toBeGreaterThan(0);
    expect(reason.fix.length).toBeGreaterThan(0);
  });
});

describe("customer email messages", () => {
  const settingNames = ["OTP_FROM_EMAIL", "EMAIL_PROVIDER", "RESEND_API_KEY", "BREVO_API_KEY", "MAILERSEND_API_KEY"];

  it("name no setting, provider or DNS record", () => {
    for (const text of [EMAIL_UNAVAILABLE_MESSAGE, EMAIL_REJECTED_MESSAGE]) {
      for (const name of settingNames) expect(text).not.toContain(name);
      expect(text).not.toMatch(/DNS|MX|TXT|CNAME|HTTP/);
    }
  });

  it("say what the customer can do next", () => {
    expect(EMAIL_UNAVAILABLE_MESSAGE).toContain("try again");
    expect(EMAIL_UNAVAILABLE_MESSAGE).toContain("contact support");
    expect(EMAIL_REJECTED_MESSAGE).toContain("spelled correctly");
    expect(EMAIL_REJECTED_MESSAGE).toContain("contact support");
  });
});
