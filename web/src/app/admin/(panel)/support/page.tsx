import type { Metadata } from "next";
import Link from "next/link";
import { messageFrom } from "@/lib/admin-guard";
import { setSupportStatusAction } from "./actions";
import {
  SUPPORT_STATUSES,
  getSupportCounts,
  listAdminSupportMessages,
} from "@/lib/services/admin-catalog-lists";
import { adminListHref, parseDateBound, parsePageNumber } from "@/lib/pagination";
import { AdminDateFilter, AdminListSummary, AdminPager } from "@/components/admin/list-chrome";
import { DeleteButton } from "@/components/admin/delete-button";

import { requireCapabilityPage } from "@/lib/admin-guard";
import { can } from "@/lib/permissions";
export const metadata: Metadata = { title: "Support", robots: { index: false, follow: false } };

const BASE = "/admin/support";
const FILTERS = [...SUPPORT_STATUSES, "all"] as const;

export default async function AdminSupportPage({
  searchParams,
}: {
  searchParams: Promise<{ notice?: string; error?: string; status?: string; q?: string; from?: string; to?: string; page?: string }>;
}) {
  const staff = await requireCapabilityPage("support", "read");
  const canDelete = can(staff.role, "support", "write");
  const params = await searchParams;
  const flash = messageFrom(params);
  const filter = FILTERS.includes((params.status ?? "new") as any) ? (params.status ?? "new") : "new";
  const q = params.q?.trim() || undefined;
  const from = parseDateBound(params.from, "start");
  const to = parseDateBound(params.to, "end");

  const [result, counts] = await Promise.all([
    listAdminSupportMessages({
      status: filter === "all" ? undefined : filter,
      q,
      from,
      to,
      page: parsePageNumber(params.page),
    }),
    getSupportCounts(),
  ]);
  const messages = result.items;
  const total = Object.values(counts).reduce((sum, count) => sum + count, 0);
  const filters = { status: filter, q, from: params.from?.trim(), to: params.to?.trim() };
  const hasFilter = Boolean(q || params.from || params.to);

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
            href={adminListHref(BASE, {
              status: value,
              q,
              from: filters.from,
              to: filters.to,
            })}
            className={`border px-2.5 py-1 uppercase tracking-wider ${
              filter === value ? "border-ink bg-ink text-ivory" : "border-line text-ink-soft"
            }`}
          >
            {value === "all" ? "All" : value} {value === "all" ? `(${total})` : `(${counts[value] ?? 0})`}
          </Link>
        ))}
      </nav>

      <div className="mt-4">
        <AdminListSummary total={result.total} page={result.page} perPage={result.perPage} singular="message" />
      </div>

      <AdminDateFilter
        base={BASE}
        from={params.from}
        to={params.to}
        hasFilter={hasFilter}
        clearHref={adminListHref(BASE, { status: filter })}
      >
        <label className="flex flex-col gap-1 text-xs uppercase tracking-wider text-ink-soft">
          Search
          <input
            name="q"
            defaultValue={params.q ?? ""}
            placeholder="Name, email or subject"
            className="w-52 border border-line bg-ivory px-3 py-1.5 text-sm normal-case tracking-normal text-ink"
          />
        </label>
        <input type="hidden" name="status" value={filter} />
      </AdminDateFilter>

      {messages.length === 0 ? (
        <p className="mt-6 border border-line bg-sand/30 p-6 text-sm text-ink-soft">
          {hasFilter
            ? "No messages match this filter."
            : filter === "new"
              ? "No unanswered messages. Nice."
              : "No messages in this view."}
        </p>
      ) : (
        <ul className="mt-6 space-y-4">
          {messages.map((message) => (
            <li key={message.id} className="border border-line p-4">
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
                      <input type="hidden" name="id" value={message.id} />
                      <input type="hidden" name="status" value="read" />
                      <button type="submit" className="border border-line px-2.5 py-1 text-[0.625rem] uppercase tracking-wider hover:border-ink">
                        Mark read
                      </button>
                    </form>
                  ) : null}
                  {message.status !== "archived" ? (
                    <form action={setSupportStatusAction}>
                      <input type="hidden" name="id" value={message.id} />
                      <input type="hidden" name="status" value="archived" />
                      <button type="submit" className="border border-line px-2.5 py-1 text-[0.625rem] uppercase tracking-wider hover:border-ink">
                        Archive
                      </button>
                    </form>
                  ) : (
                    <form action={setSupportStatusAction}>
                      <input type="hidden" name="id" value={message.id} />
                      <input type="hidden" name="status" value="new" />
                      <button type="submit" className="border border-line px-2.5 py-1 text-[0.625rem] uppercase tracking-wider hover:border-ink">
                        Reopen
                      </button>
                    </form>
                  )}
                  {canDelete ? (
                    <DeleteButton
                      endpoint={`/api/v1/admin/support/${message.id}`}
                      confirmText="Delete this message permanently?"
                    />
                  ) : null}
                </div>
              </div>
              <p className="mt-3 whitespace-pre-wrap text-sm text-ink-soft">{message.message}</p>
            </li>
          ))}
        </ul>
      )}

      <AdminPager base={BASE} page={result.page} pages={result.pages} filters={filters} />
    </div>
  );
}
