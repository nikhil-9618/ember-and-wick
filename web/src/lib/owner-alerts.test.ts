import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  alertClaimDecided,
  alertClaimSubmitted,
  alertContactMessage,
  alertNewCustomer,
  alertOrderCancelled,
  alertOrderPaid,
  alertOrderPlaced,
  alertOrderStatus,
  alertPaymentFailed,
  alertRefundCompleted,
  alertRefundFailed,
  alertRefundRequested,
  alertReviewSubmitted,
  alertStockLow,
} from "./services/owner-alerts";
import {
  DEFAULT_OWNER_ALERT_EMAIL,
  isOwnerMailbox,
  ownerAlertAddress,
  sendPasswordResetEmail,
  sendVerificationEmail,
} from "./services/email";

const MANAGED_KEYS = [
  "BREVO_API_KEY",
  "MAILERSEND_API_KEY",
  "RESEND_API_KEY",
  "OTP_FROM_EMAIL",
  "EMAIL_PROVIDER",
  "EMAIL_FROM_NAME",
  "EMAIL_REPLY_TO",
  "EMAIL_API_BASE",
  "OWNER_ALERT_EMAIL",
  "MONGODB_URI",
];

let saved: Record<string, string | undefined> = {};

function useEnv(values: Record<string, string>): void {
  for (const key of MANAGED_KEYS) delete process.env[key];
  Object.assign(process.env, values);
}

beforeEach(() => {
  saved = Object.fromEntries(MANAGED_KEYS.map((key) => [key, process.env[key]]));
  useEnv({
    EMAIL_PROVIDER: "resend",
    RESEND_API_KEY: "re_test",
    OTP_FROM_EMAIL: "noreply@emberandwick.cv",
    EMAIL_FROM_NAME: "Ember & Wick",
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  for (const key of MANAGED_KEYS) {
    delete process.env[key];
    if (saved[key] !== undefined) process.env[key] = saved[key];
  }
});

interface Sent {
  url: string;
  headers: Record<string, string>;
  body: any;
}

function stubProvider(): Sent[] {
  const sent: Sent[] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    sent.push({
      url,
      headers: (init.headers ?? {}) as Record<string, string>,
      body: JSON.parse(String(init.body)),
    });
    return new Response(JSON.stringify({ id: "email_test" }), { status: 200 });
  });
  return sent;
}

describe("owner alert address", () => {
  it("defaults to contactemberandwick@gmail.com", async () => {
    expect(DEFAULT_OWNER_ALERT_EMAIL).toBe("contactemberandwick@gmail.com");
    expect(await ownerAlertAddress()).toBe("contactemberandwick@gmail.com");
  });

  it("uses OWNER_ALERT_EMAIL when it is set", async () => {
    process.env.OWNER_ALERT_EMAIL = "other@example.com";
    expect(await ownerAlertAddress()).toBe("other@example.com");
  });
});

describe("the owner inbox never receives a sign-up or customer reset code", () => {
  it("recognises the owner address and its plus aliases", () => {
    expect(isOwnerMailbox("contactemberandwick@gmail.com")).toBe(true);
    expect(isOwnerMailbox("CONTACTEMBERANDWICK+test@gmail.com")).toBe(true);
    expect(isOwnerMailbox("contactemberandwick+mailtest@gmail.com")).toBe(true);
    expect(isOwnerMailbox("contactemberandwick@googlemail.com")).toBe(false);
    expect(isOwnerMailbox("customer@example.com")).toBe(false);
    expect(isOwnerMailbox("contactemberandwick2@gmail.com")).toBe(false);
  });

  it("refuses to send a verification code to the owner inbox", async () => {
    const sent = stubProvider();
    await expect(
      sendVerificationEmail("contactemberandwick+mailtest@gmail.com", "123456"),
    ).rejects.toMatchObject({ status: 409, code: "conflict" });
    expect(sent).toHaveLength(0);
  });

  it("refuses a reset code to the owner inbox by default", async () => {
    const sent = stubProvider();
    await expect(sendPasswordResetEmail("contactemberandwick@gmail.com", "123456")).rejects.toMatchObject({
      status: 409,
      code: "conflict",
    });
    expect(sent).toHaveLength(0);
  });

  it("allows a staff reset code to the owner inbox when the staff flow asks", async () => {
    const sent = stubProvider();
    await sendPasswordResetEmail("contactemberandwick@gmail.com", "123456", { allowOwner: true });
    expect(sent).toHaveLength(1);
    expect(sent[0]!.body.to).toEqual(["contactemberandwick@gmail.com"]);
  });

  it("still sends customer codes from noreply@emberandwick.cv", async () => {
    const sent = stubProvider();
    await sendVerificationEmail("customer@example.com", "123456");
    expect(sent).toHaveLength(1);
    expect(sent[0]!.body.from).toBe("Ember & Wick <noreply@emberandwick.cv>");
    expect(sent[0]!.body.to).toEqual(["customer@example.com"]);
  });
});

describe("every owner alert sends an email", () => {
  const cases: { name: string; subject: string; path: string; send: () => Promise<void> }[] = [
    {
      name: "order placed",
      subject: "New order: EW-1001",
      path: "/admin/orders/EW-1001",
      send: () =>
        alertOrderPlaced({
          number: "EW-1001",
          email: "customer@example.com",
          total: 120000,
          items: ["Amber Candle x1"],
          couponCode: "WELCOME10",
          notes: "Gift wrap",
          lowStock: [{ label: "Amber Candle", sku: "AMB-1", stock: 2, threshold: 5 }],
        }),
    },
    {
      name: "order paid",
      subject: "Paid: EW-1001",
      path: "/admin/orders/EW-1001",
      send: () =>
        alertOrderPaid({ number: "EW-1001", email: "customer@example.com", total: 120000 }),
    },
    {
      name: "payment failed",
      subject: "Payment failed: EW-1001",
      path: "/admin/orders/EW-1001",
      send: () =>
        alertPaymentFailed(
          { number: "EW-1001", email: "customer@example.com", total: 120000 },
          { code: "BAD_REQUEST", description: "Card declined" },
        ),
    },
    {
      name: "order status change",
      subject: "Order EW-1001: Shipped",
      path: "/admin/orders/EW-1001",
      send: () =>
        alertOrderStatus({
          number: "EW-1001",
          email: "customer@example.com",
          fromLabel: "Packed",
          toLabel: "Shipped",
          carrier: "India Post",
          tracking: "TRK123",
          note: "Left the studio",
          by: "contactemberandwick@gmail.com",
        }),
    },
    {
      name: "order cancelled",
      subject: "Order cancelled: EW-1001",
      path: "/admin/orders/EW-1001",
      send: () =>
        alertOrderCancelled({
          number: "EW-1001",
          email: "customer@example.com",
          total: 120000,
          by: "customer",
          reason: "Changed mind",
        }),
    },
    {
      name: "low stock",
      subject: "Low stock: AMB-1",
      path: "/admin/inventory",
      send: () =>
        alertStockLow({
          name: "Amber Candle",
          variantName: "200g",
          sku: "AMB-1",
          stock: 2,
          threshold: 5,
          by: "contactemberandwick@gmail.com",
        }),
    },
    {
      name: "new customer",
      subject: "New customer: Asha Rao",
      path: "/admin/customers",
      send: () =>
        alertNewCustomer({ name: "Asha Rao", email: "asha@example.com", phone: "+91 90000 00000" }),
    },
    {
      name: "contact message",
      subject: "New message: Order question",
      path: "/admin/support",
      send: () =>
        alertContactMessage({
          name: "Asha Rao",
          email: "asha@example.com",
          subject: "Order question",
          message: "When will my order ship?",
        }),
    },
    {
      name: "review submitted",
      subject: "New review: 5★ for Amber Candle",
      path: "/admin/reviews",
      send: () =>
        alertReviewSubmitted({
          productName: "Amber Candle",
          rating: 5,
          title: "Lovely scent",
          body: "Burns well.",
          customer: "asha@example.com",
        }),
    },
    {
      name: "claim submitted",
      subject: "New claim: CLM-1",
      path: "/admin/claims",
      send: () =>
        alertClaimSubmitted({
          reference: "CLM-1",
          type: "damaged_item",
          quantity: 1,
          amount: 50000,
          resolution: "refund",
          description: "Jar arrived cracked",
          by: "staff@example.com",
        }),
    },
    {
      name: "claim decided",
      subject: "Claim approved: CLM-1",
      path: "/admin/claims",
      send: () =>
        alertClaimDecided({
          reference: "CLM-1",
          decision: "approved",
          note: "Photo checked",
          by: "contactemberandwick@gmail.com",
        }),
    },
    {
      name: "refund requested",
      subject: "Refund started: EW-1001",
      path: "/admin/refunds",
      send: () =>
        alertRefundRequested({
          orderNumber: "EW-1001",
          amount: 120000,
          reason: "Customer asked",
          needsApproval: false,
          requestedBy: "contactemberandwick@gmail.com",
        }),
    },
    {
      name: "refund completed",
      subject: "Refund finished: EW-1001",
      path: "/admin/refunds",
      send: () =>
        alertRefundCompleted({
          orderNumber: "EW-1001",
          amount: 120000,
          reason: "Customer asked",
          providerRefundId: "rfnd_123",
        }),
    },
    {
      name: "refund failed",
      subject: "Refund failed: EW-1001",
      path: "/admin/refunds",
      send: () =>
        alertRefundFailed({
          orderNumber: "EW-1001",
          amount: 120000,
          reason: "Customer asked",
          providerRefundId: "rfnd_123",
        }),
    },
  ];

  for (const item of cases) {
    it(`sends to the owner for ${item.name}`, async () => {
      const sent = stubProvider();
      await item.send();

      expect(sent).toHaveLength(1);
      const [call] = sent;
      expect(call!.url).toBe("https://api.resend.com/emails");
      expect(call!.headers.Authorization).toBe("Bearer re_test");
      expect(call!.body.from).toBe("Ember & Wick <noreply@emberandwick.cv>");
      expect(call!.body.to).toEqual(["contactemberandwick@gmail.com"]);
      expect(call!.body.subject).toContain(item.subject);
      expect(call!.body.text).toContain(`https://www.emberandwick.cv${item.path}`);
      expect(call!.body.html).toContain(`https://www.emberandwick.cv${item.path}`);
    });
  }
});

describe("owner alerts never break the action they report", () => {
  it("swallows a provider rejection", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubGlobal(
      "fetch",
      async () => new Response(JSON.stringify({ message: "Domain not verified" }), { status: 403 }),
    );

    await expect(
      alertOrderPaid({ number: "EW-1002", email: "customer@example.com", total: 50000 }),
    ).resolves.toBeUndefined();
    expect(log).toHaveBeenCalled();
  });

  it("swallows a missing email provider", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    useEnv({ OWNER_ALERT_EMAIL: "" });
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);

    await expect(
      alertNewCustomer({ name: "Asha Rao", email: "asha@example.com" }),
    ).resolves.toBeUndefined();
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(log).toHaveBeenCalled();
  });
});
