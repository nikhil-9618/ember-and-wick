import { describe, expect, it } from "vitest";
import { webhookEventDisposition } from "./webhooks";

describe("webhook retry policy", () => {
  it("retries an event that has never been stored", () => {
    expect(webhookEventDisposition(null)).toBe("retry");
  });

  it("retries a failed event so a provider retry is not dropped", () => {
    expect(webhookEventDisposition({ status: "failed" })).toBe("retry");
  });

  it("retries an event that was received but never processed", () => {
    expect(webhookEventDisposition({ status: "received" })).toBe("retry");
  });

  it("ignores only events that already settled", () => {
    expect(webhookEventDisposition({ status: "processed" })).toBe("ignore");
    expect(webhookEventDisposition({ status: "ignored" })).toBe("ignore");
  });
});
