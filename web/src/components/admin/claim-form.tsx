"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { api, errorMessage } from "@/lib/client/api";
import { CLAIM_RESOLUTIONS, CLAIM_RESOLUTION_LABELS, CLAIM_TYPES, CLAIM_TYPE_LABELS } from "@/lib/claims";

const EMPTY = {
  type: "damaged_stock",
  orderNumber: "",
  variantId: "",
  quantity: "1",
  resolution: "replacement",
  amount: "",
  description: "",
  evidence: "",
};

export function ClaimForm() {
  const router = useRouter();
  const [form, setForm] = useState(EMPTY);
  const [requestKey, setRequestKey] = useState(() => crypto.randomUUID());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setDone(null);
    try {
      const result = await api<{ reference: string }>("/api/v1/admin/claims", {
        method: "POST",
        body: {
          type: form.type,
          orderNumber: form.orderNumber.trim() || null,
          variantId: form.variantId.trim() || null,
          quantity: Number(form.quantity),
          resolution: form.resolution,
          amount: form.resolution === "credit" ? Math.round(Number(form.amount) * 100) : 0,
          description: form.description,
          evidence: form.evidence.trim() || null,
          requestKey,
        },
      });
      setDone(`Claim ${result.reference} submitted for approval.`);
      setForm(EMPTY);
      setRequestKey(crypto.randomUUID());
      router.refresh();
    } catch (issue) {
      setError(errorMessage(issue));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="h-fit border border-line p-4">
      <h2 className="text-lg">Raise a claim</h2>
      <p className="mt-1 text-xs text-ink-soft">
        Claims are recorded for a Super Admin to decide. Nothing is restocked or credited until then.
      </p>

      <label className="mt-3 block">
        <span className="eyebrow">Type</span>
        <select
          value={form.type}
          onChange={(event) => setForm({ ...form, type: event.target.value })}
          className="mt-1 w-full border border-line bg-ivory px-2 py-1.5 text-sm"
        >
          {CLAIM_TYPES.map((type) => (
            <option key={type} value={type}>
              {CLAIM_TYPE_LABELS[type]}
            </option>
          ))}
        </select>
      </label>

      <div className="mt-3 grid grid-cols-2 gap-3">
        <label className="block">
          <span className="eyebrow">Quantity</span>
          <input
            required
            inputMode="numeric"
            min={1}
            value={form.quantity}
            onChange={(event) => setForm({ ...form, quantity: event.target.value })}
            className="mt-1 w-full border border-line bg-ivory px-2 py-1.5 text-sm"
          />
        </label>
        <label className="block">
          <span className="eyebrow">Resolution</span>
          <select
            value={form.resolution}
            onChange={(event) => setForm({ ...form, resolution: event.target.value })}
            className="mt-1 w-full border border-line bg-ivory px-2 py-1.5 text-sm"
          >
            {CLAIM_RESOLUTIONS.map((resolution) => (
              <option key={resolution} value={resolution}>
                {CLAIM_RESOLUTION_LABELS[resolution]}
              </option>
            ))}
          </select>
        </label>
      </div>

      {form.resolution === "credit" ? (
        <label className="mt-3 block">
          <span className="eyebrow">Credit amount (₹)</span>
          <input
            required
            inputMode="decimal"
            value={form.amount}
            onChange={(event) => setForm({ ...form, amount: event.target.value })}
            className="mt-1 w-full border border-line bg-ivory px-2 py-1.5 text-sm"
          />
        </label>
      ) : null}

      <label className="mt-3 block">
        <span className="eyebrow">Variant id (optional)</span>
        <input
          value={form.variantId}
          onChange={(event) => setForm({ ...form, variantId: event.target.value })}
          placeholder="var_…"
          className="mt-1 w-full border border-line bg-ivory px-2 py-1.5 text-sm"
        />
      </label>
      <label className="mt-3 block">
        <span className="eyebrow">Order number (optional)</span>
        <input
          value={form.orderNumber}
          onChange={(event) => setForm({ ...form, orderNumber: event.target.value.toUpperCase() })}
          placeholder="EW-261122-AB12C"
          className="mt-1 w-full border border-line bg-ivory px-2 py-1.5 text-sm"
        />
      </label>
      <label className="mt-3 block">
        <span className="eyebrow">What is wrong</span>
        <textarea
          required
          minLength={10}
          rows={3}
          value={form.description}
          onChange={(event) => setForm({ ...form, description: event.target.value })}
          className="mt-1 w-full border border-line bg-ivory px-2 py-1.5 text-sm"
        />
      </label>
      <label className="mt-3 block">
        <span className="eyebrow">Evidence note (optional)</span>
        <input
          value={form.evidence}
          onChange={(event) => setForm({ ...form, evidence: event.target.value })}
          placeholder="Photos on file, batch code, courier remark…"
          className="mt-1 w-full border border-line bg-ivory px-2 py-1.5 text-sm"
        />
      </label>

      {error ? <p role="alert" className="mt-3 text-sm text-clay-dark">{error}</p> : null}
      {done ? <p className="mt-3 text-sm text-sage">{done}</p> : null}

      <button
        type="submit"
        disabled={busy}
        className="mt-4 w-full bg-ink px-4 py-2.5 text-sm text-ivory hover:bg-clay-dark disabled:opacity-50"
      >
        {busy ? "Submitting…" : "Submit claim"}
      </button>
    </form>
  );
}
