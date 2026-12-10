import { redirect } from "next/navigation";
import { getStaffUser, type SessionUser } from "./auth";
import { can, isStaffRole, roleLabel, type Capability, type Need } from "./permissions";
import { recordAudit } from "./services/audit";

/**
 * Page and server-action guard for the admin panel.
 *
 * The admin layout already redirects, but server actions are independently
 * addressable endpoints: every action calls this again so a customer who learns
 * an action id still cannot run it.
 */
/**
 * Page and server-action guard for one capability of the PRD §5 matrix.
 *
 * The admin layout admits any staff role; each page and every server action
 * re-checks the capability, because a server action is an independently
 * addressable endpoint that a hidden link does not protect.
 */
export async function requireCapabilityPage(
  capability: Capability,
  need: Need = "read",
  returnTo = "/admin",
): Promise<SessionUser> {
  const user = await getStaffUser();
  if (!user) redirect(`/admin/login?next=${encodeURIComponent(returnTo)}`);
  if (!isStaffRole(user.role)) redirect("/account");
  if (!can(user.role, capability, need)) {
    try {
      await recordAudit({
        actor: { id: user.id, email: user.email },
        action: "authz.denied",
        entityType: "permission",
        entityId: capability,
        summary: `${roleLabel(user.role)} denied ${need} on ${capability} (page)`,
        detail: { capability, need, page: returnTo },
      });
    } catch {
      // The redirect still happens if the audit write is unavailable.
    }
    redirect(
      `/admin?error=${encodeURIComponent(
        `${roleLabel(user.role)} does not have access to this area. Ask a Super Admin.`,
      )}`,
    );
  }
  return user;
}

/** Super Admin pages only (staff, roles, settings). */
export async function requireAdminPage(returnTo = "/admin"): Promise<SessionUser> {
  return requireCapabilityPage("settings", "manage", returnTo);
}

/** A trimmed string field from a submitted form. */
export function field(form: FormData, name: string): string {
  const value = form.get(name);
  return typeof value === "string" ? value.trim() : "";
}

/** A trimmed string field, or null when it was left empty. */
export function optionalField(form: FormData, name: string): string | null {
  const value = field(form, name);
  return value.length > 0 ? value : null;
}

/** A whole number from a form, falling back when it is missing or invalid. */
export function intField(form: FormData, name: string, fallback = 0): number {
  const raw = Number(field(form, name));
  return Number.isFinite(raw) ? Math.trunc(raw) : fallback;
}

/** Checkbox / switch fields arrive as "on" only when checked. */
export function boolField(form: FormData, name: string): boolean {
  const value = form.get(name);
  return value === "on" || value === "true" || value === "1";
}

/** Sends the operator back to a page with a one-line message. */
export function backWith(path: string, key: "notice" | "error", message: string): never {
  const separator = path.includes("?") ? "&" : "?";
  redirect(`${path}${separator}${key}=${encodeURIComponent(message)}`);
}

export function messageFrom(params: { notice?: string; error?: string }): {
  notice: string | null;
  error: string | null;
} {
  return { notice: params.notice?.trim() || null, error: params.error?.trim() || null };
}
