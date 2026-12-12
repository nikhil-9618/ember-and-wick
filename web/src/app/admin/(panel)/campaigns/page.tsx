import type { Metadata } from "next";
import { messageFrom } from "@/lib/admin-guard";
import { campaignRecipients, SEGMENT_LABELS } from "@/lib/services/content";
import { listAdminCampaigns } from "@/lib/services/admin-content-lists";
import { emailConfigIssue } from "@/lib/services/email";
import { parseDateBound, parsePageNumber } from "@/lib/pagination";
import { AdminDateFilter, AdminListSummary, AdminPager } from "@/components/admin/list-chrome";
import { createCampaignAction, deleteCampaignAction, sendCampaignAction } from "./actions";

import { requireCapabilityPage } from "@/lib/admin-guard";
export const metadata: Metadata = { title: "Campaigns", robots: { index: false, follow: false } };

const STATUS_STYLES: Record<string, string> = {
  draft: "bg-sand text-ink-soft",
  sending: "bg-clay/10 text-clay-dark",
  sent: "bg-sage/15 text-sage",
  failed: "bg-clay/15 text-clay-dark",
};

export default async function AdminCampaignsPage({
  searchParams,
}: {
  searchParams: Promise<{ notice?: string; error?: string; from?: string; to?: string; page?: string }>;
}) {
  await requireCapabilityPage("campaigns", "read");
  const params = await searchParams;
  const flash = messageFrom(params);
  const [result, audience, emailIssue] = await Promise.all([
    listAdminCampaigns({
      from: parseDateBound(params.from, "start"),
      to: parseDateBound(params.to, "end"),
      page: parsePageNumber(params.page),
    }),
    Promise.all([
      campaignRecipients("all_customers", 5000),
      campaignRecipients("buyers", 5000),
      campaignRecipients("non_buyers", 5000),
    ]),
    emailConfigIssue(),
  ]);
  const [allCount, buyerCount, nonBuyerCount] = audience.map((list) => list.length);
  const campaigns = result.items;

  return (
    <div>
      <h1 className="text-2xl">Campaigns</h1>
      <p className="mt-1 text-sm text-ink-soft">
        Write an email once, choose an audience, then send it through the configured provider. Each send is recorded with
        delivery counts.
      </p>

      {flash.notice ? <p className="mt-4 border border-sage/40 bg-sage/10 px-3 py-2 text-sm text-sage">{flash.notice}</p> : null}
      {flash.error ? <p className="mt-4 border border-clay/40 bg-clay/10 px-3 py-2 text-sm text-clay-dark">{flash.error}</p> : null}
      {emailIssue ? (
        <p className="mt-4 border border-line bg-sand/30 px-3 py-2 text-sm text-ink-soft">
          Email is not ready yet: {emailIssue}
        </p>
      ) : null}

      <div className="mt-6 grid gap-4 sm:grid-cols-3">
        <div className="border border-line bg-sand/30 p-4">
          <p className="eyebrow">All customers</p>
          <p className="mt-1 text-2xl">{allCount}</p>
        </div>
        <div className="border border-line bg-sand/30 p-4">
          <p className="eyebrow">Have ordered</p>
          <p className="mt-1 text-2xl">{buyerCount}</p>
        </div>
        <div className="border border-line bg-sand/30 p-4">
          <p className="eyebrow">Not ordered yet</p>
          <p className="mt-1 text-2xl">{nonBuyerCount}</p>
        </div>
      </div>

      <form action={createCampaignAction} className="mt-8 grid gap-3 border border-line p-4 sm:grid-cols-4">
        <h2 className="text-lg sm:col-span-4">New campaign</h2>
        <label className="block sm:col-span-2">
          <span className="eyebrow">Internal name</span>
          <input name="name" required className="mt-1 w-full border border-line bg-ivory px-2 py-1.5 text-sm" />
        </label>
        <label className="block sm:col-span-2">
          <span className="eyebrow">Audience</span>
          <select name="segment" className="mt-1 w-full border border-line bg-ivory px-2 py-1.5 text-sm">
            <option value="all_customers">All customers ({allCount})</option>
            <option value="buyers">Customers with a paid order ({buyerCount})</option>
            <option value="non_buyers">Customers without an order ({nonBuyerCount})</option>
          </select>
        </label>
        <label className="block sm:col-span-4">
          <span className="eyebrow">Subject</span>
          <input name="subject" required maxLength={140} className="mt-1 w-full border border-line bg-ivory px-2 py-1.5 text-sm" />
        </label>
        <label className="block sm:col-span-4">
          <span className="eyebrow">Message</span>
          <textarea
            name="body"
            required
            rows={6}
            minLength={20}
            maxLength={5000}
            className="mt-1 w-full border border-line bg-ivory px-2 py-1.5 text-sm"
            placeholder="Blank lines separate paragraphs. Plain text is turned into a simple HTML email."
          />
        </label>
        <div className="sm:col-span-4">
          <button type="submit" className="bg-ink px-4 py-2 text-sm text-ivory hover:bg-clay-dark">
            Save draft
          </button>
        </div>
      </form>

      <div className="mt-6">
        <AdminListSummary total={result.total} page={result.page} perPage={result.perPage} singular="campaign" />
      </div>
      <AdminDateFilter
        base="/admin/campaigns"
        from={params.from}
        to={params.to}
        hasFilter={Boolean(params.from || params.to)}
      />

      {campaigns.length === 0 ? (
        <p className="mt-6 border border-line bg-sand/30 p-6 text-sm text-ink-soft">
          {params.from || params.to ? "No campaigns in that date range." : "No campaigns yet."}
        </p>
      ) : (
        <ul className="mt-8 space-y-4">
          {campaigns.map((campaign) => (
            <li key={campaign.id} className="border border-line p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-medium">{campaign.name}</p>
                  <p className="text-xs text-ink-soft">
                    {campaign.subject} · {SEGMENT_LABELS[campaign.segment]}
                  </p>
                </div>
                <span className={`px-2 py-0.5 text-xs uppercase tracking-wider ${STATUS_STYLES[campaign.status] ?? "bg-sand"}`}>
                  {campaign.status}
                </span>
              </div>
              <p className="mt-2 line-clamp-3 whitespace-pre-wrap text-xs text-ink-soft">{campaign.body}</p>
              <div className="mt-3 flex flex-wrap items-center gap-3 text-xs">
                {campaign.status === "sent" ? (
                  <span className="text-sage">
                    Sent to {campaign.sentCount}
                    {campaign.failedCount ? ` · ${campaign.failedCount} failed` : ""}
                    {campaign.sentAt ? ` · ${new Date(campaign.sentAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}` : ""}
                  </span>
                ) : (
                  <form action={sendCampaignAction}>
                    <input type="hidden" name="id" value={campaign.id} />
                    <button type="submit" className="border border-ink px-3 py-1 text-[0.625rem] uppercase tracking-wider hover:bg-sand">
                      Send now
                    </button>
                  </form>
                )}
                {campaign.status !== "sent" ? (
                  <form action={deleteCampaignAction}>
                    <input type="hidden" name="id" value={campaign.id} />
                    <button type="submit" className="text-[0.625rem] uppercase tracking-wider text-clay-dark hover:underline">
                      Delete draft
                    </button>
                  </form>
                ) : null}
                {campaign.error ? <span className="text-clay-dark">Last error: {campaign.error}</span> : null}
              </div>
            </li>
          ))}
        </ul>
      )}

      <AdminPager
        base="/admin/campaigns"
        page={result.page}
        pages={result.pages}
        filters={{ from: params.from?.trim(), to: params.to?.trim() }}
      />
    </div>
  );
}
