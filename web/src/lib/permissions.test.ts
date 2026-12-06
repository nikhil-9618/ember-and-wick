import { describe, expect, it } from "vitest";
import {
  ROLE_CATALOGUE,
  accessFor,
  adminCanOpen,
  can,
  capabilityForPath,
  isStaffRole,
  normaliseRole,
  roleLabel,
  type Capability,
  type Role,
} from "./permissions";

const CAPABILITIES: Capability[] = [
  "dashboard",
  "products",
  "claims",
  "images",
  "inventory",
  "stock_adjust",
  "orders",
  "order_status",
  "order_cancel",
  "refunds",
  "payments",
  "customers",
  "coupons",
  "campaigns",
  "cms",
  "reports",
  "support",
  "staff",
  "settings",
  "audit_log",
];

const CUSTOMER: Role = "customer";

describe("role catalogue", () => {
  it("has the seven staff roles of PRD §5", () => {
    expect(ROLE_CATALOGUE.map((definition) => definition.role)).toEqual([
      "super_admin",
      "product_manager",
      "inventory_manager",
      "fulfilment_manager",
      "finance_manager",
      "support_agent",
      "marketing_manager",
    ]);
  });

  it("treats the legacy admin role as the Super Admin", () => {
    expect(normaliseRole("admin")).toBe("super_admin");
    expect(isStaffRole("admin")).toBe(true);
    for (const capability of CAPABILITIES) {
      expect(accessFor("admin", capability)).toBe(accessFor("super_admin", capability));
    }
  });

  it("never treats a customer as staff and gives them no access", () => {
    expect(isStaffRole(CUSTOMER)).toBe(false);
    for (const capability of CAPABILITIES) {
      expect(accessFor(CUSTOMER, capability)).toBe("none");
      expect(can(CUSTOMER, capability, "read")).toBe(false);
    }
  });
});

describe("permission matrix", () => {
  it("gives the Super Admin every management capability", () => {
    for (const capability of CAPABILITIES) {
      expect(can("super_admin", capability, "read")).toBe(true);
    }
    for (const capability of [
      "products",
      "stock_adjust",
      "refunds",
      "staff",
      "settings",
      "audit_log",
    ] as Capability[]) {
      expect(can("super_admin", capability, "manage")).toBe(true);
    }
  });

  it("splits price from stock between the product and inventory managers", () => {
    expect(can("product_manager", "products", "manage")).toBe(true);
    expect(can("product_manager", "stock_adjust", "write")).toBe(false);
    expect(can("inventory_manager", "stock_adjust", "manage")).toBe(true);
    expect(can("inventory_manager", "products", "write")).toBe(false);
  });

  it("lets the Product Manager submit a claim but not approve it", () => {
    expect(accessFor("product_manager", "claims")).toBe("limited");
    expect(can("product_manager", "claims", "write")).toBe(true);
    expect(can("product_manager", "claims", "manage")).toBe(false);
    expect(can("finance_manager", "claims", "read")).toBe(false);
  });

  it("lets support request a refund but only finance issue it", () => {
    expect(accessFor("support_agent", "refunds")).toBe("limited");
    expect(can("support_agent", "refunds", "write")).toBe(true);
    expect(can("support_agent", "refunds", "manage")).toBe(false);
    expect(can("finance_manager", "refunds", "manage")).toBe(true);
    expect(can("fulfilment_manager", "refunds", "read")).toBe(false);
  });

  it("keeps staff, settings and the audit log away from everyone but the Super Admin", () => {
    for (const role of ROLE_CATALOGUE.map((definition) => definition.role)) {
      if (role === "super_admin") continue;
      expect(can(role, "staff", "read")).toBe(false);
      expect(can(role, "settings", "read")).toBe(false);
    }
    expect(can("finance_manager", "audit_log", "read")).toBe(true);
    expect(can("finance_manager", "audit_log", "write")).toBe(false);
  });

  it("gives marketing the content and coupon rows", () => {
    expect(can("marketing_manager", "cms", "manage")).toBe(true);
    expect(can("marketing_manager", "coupons", "manage")).toBe(true);
    expect(can("marketing_manager", "products", "read")).toBe(true);
    expect(can("marketing_manager", "products", "write")).toBe(false);
    // Marketing may change alt text and banner images (limited), not the media order.
    expect(accessFor("marketing_manager", "images")).toBe("limited");
    expect(can("marketing_manager", "images", "manage")).toBe(false);
  });

  it("gives fulfilment order processing and shipping, not finance operations", () => {
    expect(can("fulfilment_manager", "orders", "manage")).toBe(true);
    expect(can("fulfilment_manager", "order_status", "write")).toBe(true);
    expect(can("fulfilment_manager", "order_cancel", "write")).toBe(true);
    expect(can("fulfilment_manager", "payments", "read")).toBe(true);
    expect(can("fulfilment_manager", "refunds", "manage")).toBe(false);
  });

  it("allows the read-only roles to read but never write", () => {
    for (const role of ["product_manager", "inventory_manager", "fulfilment_manager", "finance_manager"] as Role[]) {
      expect(can(role, "orders", "read")).toBe(true);
    }
    expect(can("finance_manager", "orders", "read")).toBe(true);
    // Finance sees payments and settlements, but not order-status changes.
    expect(can("finance_manager", "order_status", "write")).toBe(false);
    expect(can("finance_manager", "refunds", "manage")).toBe(true);
  });
});

describe("admin paths", () => {
  it("maps each area to its capability", () => {
    expect(capabilityForPath("/admin")).toBe("dashboard");
    expect(capabilityForPath("/admin/products/new")).toBe("products");
    expect(capabilityForPath("/admin/inventory")).toBe("inventory");
    expect(capabilityForPath("/admin/orders/EW-1")).toBe("orders");
    expect(capabilityForPath("/admin/settings")).toBe("settings");
    expect(capabilityForPath("/admin/audit")).toBe("audit_log");
    expect(capabilityForPath("/admin/analytics")).toBe("reports");
  });

  it("hides exactly the areas the role cannot read", () => {
    expect(adminCanOpen("product_manager", "/admin/products")).toBe(true);
    expect(adminCanOpen("product_manager", "/admin/settings")).toBe(false);
    expect(adminCanOpen("inventory_manager", "/admin/inventory")).toBe(true);
    expect(adminCanOpen("inventory_manager", "/admin/coupons")).toBe(false);
    expect(adminCanOpen("support_agent", "/admin/support")).toBe(true);
    expect(adminCanOpen("support_agent", "/admin/staff")).toBe(false);
    expect(adminCanOpen("marketing_manager", "/admin/banners")).toBe(true);
    expect(adminCanOpen("marketing_manager", "/admin/orders")).toBe(false);
    expect(adminCanOpen("finance_manager", "/admin/payments")).toBe(true);
    expect(adminCanOpen("finance_manager", "/admin/products")).toBe(true);
    expect(adminCanOpen("finance_manager", "/admin/coupons")).toBe(true);
    expect(adminCanOpen("fulfilment_manager", "/admin/coupons")).toBe(false);
    expect(adminCanOpen("super_admin", "/admin/staff")).toBe(true);
  });

  it("labels every role", () => {
    expect(roleLabel("super_admin")).toBe("Super Admin");
    expect(roleLabel("support_agent")).toBe("Support Agent");
    expect(roleLabel(CUSTOMER)).toBe("Customer");
  });
});
