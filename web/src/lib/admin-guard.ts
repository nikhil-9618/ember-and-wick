import { redirect } from "next/navigation";
import { getCurrentUser, type SessionUser } from "./auth";

/**
 * Page and server-action guard for the admin panel.
 *
 * The admin layout already redirects, but server actions are independently
 * addressable endpoints: every action calls this again so a customer who learns
 * an action id still cannot run it.
 */
export async function requireAdminPage(returnTo = "/admin"): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(returnTo)}`);
  if (user.role !== "admin") redirect("/account");
  return user;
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
