import { getDb } from "@/lib/db";
import { apiRoute, getSearchParams } from "@/lib/http";
import { requireAdminCapability } from "@/lib/auth";

function csvCell(value: unknown): string {
  const text = value === null || value === undefined ? "" : String(value);
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function dateBound(value: string | null, fallback: string): string {
  if (value && /^\d{4}-\d{2}-\d{2}$/.test(value)) return `${value}T00:00:00.000Z`;
  return fallback;
}

/**
 * Order export for the reports page. Admin-only, and the CSV is generated on the
 * server from the database so no customer data is trusted from the browser.
 */
export const GET = apiRoute(async (request) => {
  await requireAdminCapability(request, "reports");
  const params = getSearchParams(request.url);
  const from = dateBound(params.get("from"), new Date(Date.now() - 30 * 86400000).toISOString());
  const toRaw = params.get("to");
  const to = toRaw && /^\d{4}-\d{2}-\d{2}$/.test(toRaw) ? `${toRaw}T23:59:59.999Z` : new Date().toISOString();

  const db = await getDb();
  const orders = await db.orders
    .find({ created_at: { $gte: from, $lte: to } } as any)
    .sort({ created_at: 1 })
    .limit(5000)
    .toArray() as any[];

  const header = [
    "order_number",
    "created_at",
    "email",
    "status",
    "payment_status",
    "subtotal",
    "discount",
    "shipping",
    "tax",
    "total",
    "currency",
    "coupon",
    "carrier",
    "tracking",
  ];
  const lines = [header.join(",")];
  for (const order of orders) {
    lines.push(
      [
        order.number,
        order.created_at,
        order.email,
        order.status,
        order.payment_status,
        (order.subtotal / 100).toFixed(2),
        (order.discount / 100).toFixed(2),
        (order.shipping_fee / 100).toFixed(2),
        (order.tax / 100).toFixed(2),
        (order.total / 100).toFixed(2),
        order.currency,
        order.coupon_code,
        order.carrier,
        order.tracking_number,
      ]
        .map(csvCell)
        .join(","),
    );
  }

  return new Response(`${lines.join("\n")}\n`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="ember-and-wick-orders-${from.slice(0, 10)}-to-${to.slice(0, 10)}.csv"`,
      "Cache-Control": "no-store",
    },
  });
});
