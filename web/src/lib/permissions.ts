/**
 * Roles and the permission matrix — PRD §5.
 *
 * Every cell of the matrix is decided here and enforced on the server by
 * `requireCapability` (HTTP) and `requireCapabilityPage` (server components and
 * server actions). Hiding a control in the UI is never the control.
 *
 * `admin` is accepted as the legacy name of `super_admin`, so accounts created
 * before the role catalogue existed keep their current access.
 */

export type StaffRole =
  | "super_admin"
  | "product_manager"
  | "inventory_manager"
  | "fulfilment_manager"
  | "finance_manager"
  | "support_agent"
  | "marketing_manager";

export type Role = "customer" | StaffRole | "admin";

/** A capability is one row of the PRD §5 permission matrix. */
export type Capability =
  | "dashboard"
  | "products"
  | "claims"
  | "images"
  | "inventory"
  | "stock_adjust"
  | "orders"
  | "order_status"
  | "order_cancel"
  | "refunds"
  | "payments"
  | "customers"
  | "coupons"
  | "campaigns"
  | "cms"
  | "reports"
  | "support"
  | "staff"
  | "settings"
  | "audit_log";

export type Access = "full" | "limited" | "read" | "none";

/**
 * What a request needs:
 * - `read`   may view
 * - `write`  may change records (full and limited access both qualify; the
 *            handler applies the value/state limits the PRD gives limited roles)
 * - `manage` may change the record itself, approve or configure (full only)
 */
export type Need = "read" | "write" | "manage";

export interface RoleDefinition {
  role: StaffRole;
  label: string;
  summary: string;
}

export const ROLE_CATALOGUE: RoleDefinition[] = [
  {
    role: "super_admin",
    label: "Super Admin",
    summary: "Everything, including staff, roles, settings, audit logs and approvals.",
  },
  {
    role: "product_manager",
    label: "Product Manager",
    summary: "Catalogue, variants, images, scent metadata, collections and claims submission.",
  },
  {
    role: "inventory_manager",
    label: "Inventory Manager",
    summary: "Stock levels, receipts, adjustments, damaged stock and production batches.",
  },
  {
    role: "fulfilment_manager",
    label: "Fulfilment Manager",
    summary: "Order processing, packing, shipping, tracking and delivery exceptions.",
  },
  {
    role: "finance_manager",
    label: "Finance Manager",
    summary: "Payments, settlements, refunds, tax and revenue reports.",
  },
  {
    role: "support_agent",
    label: "Support Agent",
    summary: "Customer and order context, support tickets and limited refund requests.",
  },
  {
    role: "marketing_manager",
    label: "Marketing / Content Manager",
    summary: "Banners, collections display, coupons, FAQs, editorial pages and campaigns.",
  },
];

/**
 * The matrix, one string per capability in the PRD column order:
 * Super Admin, Product, Inventory, Fulfilment, Finance, Support, Marketing.
 * F = full, R = read only, L = limited, N = no access.
 */
const MATRIX_ROWS: Record<Capability, string> = {
  dashboard: "RRRRRRR",
  products: "FFRRRRR",
  claims: "FLNNNNN",
  images: "FFNNNNL",
  inventory: "FRFRRNN",
  stock_adjust: "FNFNNNN",
  orders: "FRRFFRN",
  order_status: "FNNFNLN",
  order_cancel: "FNNLLLN",
  refunds: "FNNNFLN",
  payments: "FNNRFNN",
  customers: "FNNRRRR",
  coupons: "FNNNRNF",
  campaigns: "FNNNNNF",
  cms: "FLNNNNF",
  reports: "FRRRFNR",
  support: "FNNRRFN",
  staff: "FNNNNNN",
  settings: "FNNNNNN",
  audit_log: "FNNNRNN",
};

const COLUMNS: Array<StaffRole | "admin"> = [
  "super_admin",
  "product_manager",
  "inventory_manager",
  "fulfilment_manager",
  "finance_manager",
  "support_agent",
  "marketing_manager",
];

const LETTERS: Record<string, Access> = {
  F: "full",
  R: "read",
  L: "limited",
  N: "none",
};

/** `admin` and `super_admin` are the same role; customers are not staff. */
export function normaliseRole(role: Role): StaffRole | "customer" {
  if (role === "customer") return "customer";
  if (role === "admin") return "super_admin";
  return role;
}

export function isStaffRole(role: Role): boolean {
  return normaliseRole(role) !== "customer";
}

export function accessFor(role: Role, capability: Capability): Access {
  const normalised = normaliseRole(role);
  if (normalised === "customer") return "none";
  const index = COLUMNS.indexOf(normalised);
  const row = MATRIX_ROWS[capability];
  if (index < 0 || !row || row.length !== COLUMNS.length) return "none";
  return LETTERS[row.charAt(index)] ?? "none";
}

export function satisfies(access: Access, need: Need): boolean {
  if (access === "none") return false;
  if (need === "read") return true;
  if (need === "write") return access === "full" || access === "limited";
  return access === "full";
}

export function can(role: Role, capability: Capability, need: Need = "read"): boolean {
  return satisfies(accessFor(role, capability), need);
}

export function roleDefinition(role: Role): RoleDefinition | null {
  const normalised = normaliseRole(role);
  if (normalised === "customer") return null;
  return ROLE_CATALOGUE.find((definition) => definition.role === normalised) ?? null;
}

export function roleLabel(role: Role): string {
  if (normaliseRole(role) === "customer") return "Customer";
  return roleDefinition(role)?.label ?? "Unknown role";
}

/** The full matrix for the staff page table. */
export const PERMISSION_MATRIX: Array<{ capability: Capability; label: string; access: Access[] }> = [
  { capability: "products", label: "Products and variants", access: accessRow("products") },
  { capability: "claims", label: "Claims approval", access: accessRow("claims") },
  { capability: "images", label: "Images", access: accessRow("images") },
  { capability: "inventory", label: "Inventory levels", access: accessRow("inventory") },
  { capability: "stock_adjust", label: "Stock adjustments", access: accessRow("stock_adjust") },
  { capability: "orders", label: "Orders view", access: accessRow("orders") },
  { capability: "order_status", label: "Order status updates", access: accessRow("order_status") },
  { capability: "order_cancel", label: "Cancel order", access: accessRow("order_cancel") },
  { capability: "refunds", label: "Refund approve and issue", access: accessRow("refunds") },
  { capability: "payments", label: "Payments and settlements", access: accessRow("payments") },
  { capability: "customers", label: "Customers", access: accessRow("customers") },
  { capability: "coupons", label: "Coupons and discounts", access: accessRow("coupons") },
  { capability: "campaigns", label: "Campaigns", access: accessRow("campaigns") },
  { capability: "cms", label: "CMS content", access: accessRow("cms") },
  { capability: "reports", label: "Reports and analytics", access: accessRow("reports") },
  { capability: "support", label: "Support tickets", access: accessRow("support") },
  { capability: "staff", label: "Staff and roles", access: accessRow("staff") },
  { capability: "settings", label: "Settings and integrations", access: accessRow("settings") },
  { capability: "audit_log", label: "Audit log", access: accessRow("audit_log") },
];

function accessRow(capability: Capability): Access[] {
  return COLUMNS.map((role) => accessFor(role, capability));
}

/** Which capability (and minimum need) each admin page requires. */
const PATH_RULES: Array<{ prefix: string; capability: Capability; need?: Need }> = [
  { prefix: "/admin/analytics", capability: "reports" },
  { prefix: "/admin/reports", capability: "reports" },
  { prefix: "/admin/audit", capability: "audit_log" },
  { prefix: "/admin/staff", capability: "staff" },
  { prefix: "/admin/settings", capability: "settings" },
  { prefix: "/admin/products", capability: "products" },
  { prefix: "/admin/claims", capability: "claims" },
  { prefix: "/admin/collections", capability: "cms" },
  { prefix: "/admin/inventory", capability: "inventory" },
  { prefix: "/admin/production-batches", capability: "inventory" },
  { prefix: "/admin/orders", capability: "orders" },
  { prefix: "/admin/payments", capability: "payments" },
  { prefix: "/admin/refunds", capability: "refunds" },
  { prefix: "/admin/shipping", capability: "orders" },
  { prefix: "/admin/customers", capability: "customers" },
  { prefix: "/admin/reviews", capability: "cms" },
  { prefix: "/admin/support", capability: "support" },
  { prefix: "/admin/coupons", capability: "coupons" },
  { prefix: "/admin/campaigns", capability: "campaigns" },
  { prefix: "/admin/gifting", capability: "cms" },
  { prefix: "/admin/homepage", capability: "cms" },
  { prefix: "/admin/banners", capability: "cms" },
  { prefix: "/admin/faqs", capability: "cms" },
  { prefix: "/admin/pages", capability: "cms" },
  { prefix: "/admin/blog", capability: "cms" },
  { prefix: "/admin/careers", capability: "cms" },
  { prefix: "/admin/partners", capability: "cms" },
  { prefix: "/admin/testimonials", capability: "cms" },
  { prefix: "/admin/media", capability: "cms" },
  { prefix: "/admin/about", capability: "cms" },
];

export function capabilityForPath(pathname: string): Capability {
  const match = PATH_RULES.find((rule) => pathname === rule.prefix || pathname.startsWith(`${rule.prefix}/`));
  return match?.capability ?? "dashboard";
}

export function adminCanOpen(role: Role, pathname: string): boolean {
  return can(role, capabilityForPath(pathname), "read");
}
