import { getDb } from "@/lib/db";
import { assertSameOrigin, apiRoute, json } from "@/lib/http";
import { conflict, notFound } from "@/lib/errors";
import { requireAdminCapability } from "@/lib/auth";
import { auditActor, insertAuditLog } from "@/lib/services/audit";

/**
 * Permanently removes a customer account that has no orders, with its sessions,
 * cart, addresses, wishlist, notifications, device tokens and code challenges.
 * Super Admin only: every other role has read-only access to customers.
 */
export const DELETE = apiRoute<{ params: Promise<{ id: string }> }>(async (request, { params }) => {
  assertSameOrigin(request);
  const auth = await requireAdminCapability(request, "customers");
  const { id } = await params;
  const db = await getDb();

  const user = (await db.users.findOne({ _id: id })) as
    | { _id: string; email: string; role: string }
    | null;
  if (!user) throw notFound("Customer not found.");
  if (user.role !== "customer") throw conflict("Staff accounts cannot be deleted here.");

  const orders = await db.orders.countDocuments({ user_id: id });
  if (orders > 0) throw conflict("This customer has orders. Keep the account for the order records.");

  const carts = await db.carts.find({ user_id: id }).toArray();
  const cartIds = carts.map((cart) => cart._id);
  if (cartIds.length > 0) await db.cart_items.deleteMany({ cart_id: { $in: cartIds } } as any);

  await Promise.all([
    db.carts.deleteMany({ user_id: id }),
    db.sessions.deleteMany({ user_id: id }),
    db.addresses.deleteMany({ user_id: id }),
    db.wishlist_items.deleteMany({ user_id: id }),
    db.notifications.deleteMany({ user_id: id }),
    db.device_tokens.deleteMany({ user_id: id }),
    db.login_challenges.deleteMany({ user_id: id }),
    db.signup_otp_challenges.deleteMany({ $or: [{ user_id: id }, { email: user.email }] } as any),
    db.password_reset_challenges.deleteMany({ $or: [{ user_id: id }, { email: user.email }] } as any),
  ]);

  await db.users.deleteOne({ _id: id });
  await insertAuditLog(db, {
    actor: auditActor(auth),
    action: "customer.deleted",
    entityType: "user",
    entityId: id,
    summary: `Deleted customer account ${user.email}`,
  });

  return json({ ok: true });
});
