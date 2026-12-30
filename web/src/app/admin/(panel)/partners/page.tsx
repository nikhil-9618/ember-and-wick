import type { Metadata } from "next";
import Link from "next/link";
import { messageFrom, requireCapabilityPage } from "@/lib/admin-guard";
import { listPartners, PARTNER_KIND_LABELS, type PartnerKind } from "@/lib/services/cms";
import { createPartnerAction, deletePartnerAction, updatePartnerAction } from "./actions";

export const metadata: Metadata = { title: "Clients & Partners", robots: { index: false, follow: false } };

function PartnerFields({ partner }: { partner?: { name: string; kind: string; logoUrl: string | null; websiteUrl: string | null; description: string | null; position: number; isPublished: boolean } }) {
  return (
    <>
      <div className="grid gap-2 sm:grid-cols-3">
        <label className="block">
          <span className="eyebrow">Name</span>
          <input name="name" defaultValue={partner?.name ?? ""} required minLength={2} maxLength={120} className="mt-1 w-full border border-line bg-ivory px-2 py-1.5 text-sm" />
        </label>
        <label className="block">
          <span className="eyebrow">Type</span>
          <select name="kind" defaultValue={partner?.kind ?? "client"} className="mt-1 w-full border border-line bg-ivory px-2 py-1.5 text-sm">
            {(Object.keys(PARTNER_KIND_LABELS) as PartnerKind[]).map((kind) => (
              <option key={kind} value={kind}>{PARTNER_KIND_LABELS[kind]}</option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="eyebrow">Website (optional)</span>
          <input name="websiteUrl" type="url" defaultValue={partner?.websiteUrl ?? ""} placeholder="https://" className="mt-1 w-full border border-line bg-ivory px-2 py-1.5 text-sm" />
        </label>
      </div>
      <div className="grid gap-2 sm:grid-cols-[1fr_8rem_8rem]">
        <label className="block">
          <span className="eyebrow">Logo image link (optional)</span>
          <input name="logoUrl" defaultValue={partner?.logoUrl ?? ""} placeholder="/api/v1/media/med_... or https://..." className="mt-1 w-full border border-line bg-ivory px-2 py-1.5 text-sm" />
        </label>
        <label className="block">
          <span className="eyebrow">Position</span>
          <input name="position" inputMode="numeric" defaultValue={partner?.position ?? 0} className="mt-1 w-full border border-line bg-ivory px-2 py-1.5 text-sm" />
        </label>
        <label className="flex items-center gap-2 pt-5 text-xs text-ink-soft">
          <input type="checkbox" name="isPublished" defaultChecked={partner?.isPublished ?? true} />
          Published
        </label>
      </div>
      <label className="block">
        <span className="eyebrow">Short description (optional)</span>
        <textarea name="description" defaultValue={partner?.description ?? ""} rows={2} maxLength={500} className="mt-1 w-full border border-line bg-ivory px-2 py-1.5 text-sm" />
      </label>
    </>
  );
}

export default async function AdminPartnersPage({
  searchParams,
}: {
  searchParams: Promise<{ notice?: string; error?: string }>;
}) {
  await requireCapabilityPage("cms", "read");
  const flash = messageFrom(await searchParams);
  const partners = await listPartners(false);
  const live = partners.filter((partner) => partner.isPublished).length;

  return (
    <div>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h1 className="text-2xl">Clients &amp; Partners</h1>
          <p className="mt-1 text-sm text-ink-soft">
            Published entries appear on <Link href="/partners" className="text-clay hover:underline">/partners</Link>, grouped by type.
          </p>
        </div>
        <p className="text-xs text-ink-soft">{live} published · {partners.length - live} hidden</p>
      </div>

      {flash.notice ? <p className="mt-4 border border-sage/40 bg-sage/10 px-3 py-2 text-sm text-sage">{flash.notice}</p> : null}
      {flash.error ? <p className="mt-4 border border-clay/40 bg-clay/10 px-3 py-2 text-sm text-clay-dark">{flash.error}</p> : null}

      <form action={createPartnerAction} className="mt-6 grid gap-3 border border-line p-4">
        <h2 className="text-lg">New client or partner</h2>
        <PartnerFields />
        <div>
          <button type="submit" className="bg-ink px-4 py-2 text-sm text-ivory hover:bg-clay-dark">Add partner</button>
        </div>
      </form>

      {partners.length === 0 ? (
        <p className="mt-6 border border-line bg-sand/30 p-6 text-sm text-ink-soft">No partners yet.</p>
      ) : (
        <ul className="mt-8 space-y-5">
          {partners.map((partner) => (
            <li key={partner.id} className="border border-line p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-medium">{partner.name}</p>
                <div className="flex items-center gap-2">
                  <span className={`px-2 py-0.5 text-xs uppercase tracking-wider ${partner.isPublished ? "bg-sage/15 text-sage" : "bg-sand text-ink-soft"}`}>
                    {partner.isPublished ? "Published" : "Hidden"}
                  </span>
                  <form action={deletePartnerAction}>
                    <input type="hidden" name="id" value={partner.id} />
                    <button type="submit" className="text-[0.625rem] uppercase tracking-wider text-clay-dark hover:underline">Delete</button>
                  </form>
                </div>
              </div>
              <form action={updatePartnerAction} className="mt-3 grid gap-2">
                <input type="hidden" name="id" value={partner.id} />
                <PartnerFields partner={partner} />
                <div>
                  <button type="submit" className="border border-ink px-3 py-1.5 text-xs uppercase tracking-wider hover:bg-sand">Save</button>
                </div>
              </form>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
