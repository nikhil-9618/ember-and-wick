import type { Metadata } from "next";
import Link from "next/link";
import { getDb } from "@/lib/db";
import { messageFrom } from "@/lib/admin-guard";
import { setSupportStatusAction } from "./actions";

import { requireCapabilityPage } from "@/lib/admin-guard";
export const metadata: Metadata = { title: "Support", robots: { index: false, follow: false } };

const FILTERS = ["new", "read", "archived", "all"] as const;

export default async function AdminSupportPage({
  searchParams,
}: {
  searchParams: Promise<{ notice?: string; error?: string; status?: string }>;
}) {
  await requireCapabilityPage("support", "read");
  const params = await searchParams;
  const flash = messageFrom(params);
  const filter = FILTERS.includes((params.status ?? "new") as any) ? (params.status ?? "new") : "new";

  const db = await getDb();
  const query = filter === "all" ? {} : { status: filter };
  const messages = (await db.contact_messages.find(query as any).sort({ created_at: -1 }).limit(200).toArray()) as any[];
  const counts = await db.contact_messages
    .aggregate<{ _id: string; count: number }>([{ $group: { _id: "$status", count: { $sum: 1 } } }])
    .toArray();
  const countMap = new Map((counts as any[]).map((row) => [row._id, row.count]));

  return (
    <div>
      <h1 className="text-2xl">Support</h1>
      <p className="mt-1 text-sm text-ink-soft">
        Messages from the storefront contact form. Reply by email; the status here tracks what still needs an answer.
      </p>

      {flash.notice ? <p className="mt-4 border border-sage/40 bg-sage/10 px-3 py-2 text-sm text-sage">{flash.notice}</p> : null}
      {flash.error ? <p className="mt-4 border border-clay/40 bg-clay/10 px-3 py-2 text-sm text-clay-dark">{flash.error}</p> : null}

      <nav aria-label="Filter messages" className="mt-4 flex flex-wrap gap-2 text-xs">
        {FILTERS.map((value) => (
          <Link
            key={value}
            href={`/admin/support?status=${value}`}
            className={`border px-2.5 py-1 uppercase tracking-wider ${
              filter === value ? "border-ink bg-ink text-ivory" : "border-line text-ink-soft"
            }`}
          >
            {value === "all" ? "All" : value} {value === "all" ? `(${messages.length})` : `(${countMap.get(value) ?? 0})`}
          </Link>
        ))}
      </nav>

      {messages.length === 0 ? (
        <p className="mt-6 border border-line bg-sand/30 p-6 text-sm text-ink-soft">
          {filter === "new" ? "No unanswered messages. Nice." : "No messages in this view."}
        </p>
      ) : (
        <ul className="mt-6 space-y-4">
          {messages.map((message) => (
            <li key={message._id} className="border border-line p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-medium">
                    {message.subject ?? "No subject"}
                    <span className="ml-2 text-xs uppercase tracking-wider text-ink-soft">{message.status}</span>
                  </p>
                  <p className="text-xs text-ink-soft">
                    {message.name} ·{" "}
                    <a href={`mailto:${message.email}`} className="text-clay hover:underline">
                      {message.email}
                    </a>{" "}
                    · {new Date(message.created_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {message.status !== "read" ? (
                    <form action={setSupportStatusAction}>
                      <input type="hidden" name="id" value={message._id} />
                      <input type="hidden" name="status" value="read" />
                      <button type="submit" className="border border-line px-2.5 py-1 text-[0.625rem] uppercase tracking-wider hover:border-ink">
                        Mark read
                      </button>
                    </form>
                  ) : null}
                  {message.status !== "archived" ? (
                    <form action={setSupportStatusAction}>
                      <input type="hidden" name="id" value={message._id} />
                      <input type="hidden" name="status" value="archived" />
                      <button type="submit" className="border border-line px-2.5 py-1 text-[0.625rem] uppercase tracking-wider hover:border-ink">
                        Archive
                      </button>
                    </form>
                  ) : (
                    <form action={setSupportStatusAction}>
                      <input type="hidden" name="id" value={message._id} />
                      <input type="hidden" name="status" value="new" />
                      <button type="submit" className="border border-line px-2.5 py-1 text-[0.625rem] uppercase tracking-wider hover:border-ink">
                        Reopen
                      </button>
                    </form>
                  )}
                </div>
              </div>
              <p className="mt-3 whitespace-pre-wrap text-sm text-ink-soft">{message.message}</p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
