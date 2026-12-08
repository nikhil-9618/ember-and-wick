"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { api, errorMessage } from "@/lib/client/api";

export function ClaimDecisionButtons({
  claimId,
  disabledReason,
}: {
  claimId: string;
  disabledReason?: string | null;
}) {
  const router = useRouter();
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState<"approve" | "reject" | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function decide(decision: "approve" | "reject") {
    setBusy(decision);
    setError(null);
    try {
      await api(`/api/v1/admin/claims/${claimId}/decision`, {
        method: "POST",
        body: { decision, note },
      });
      router.refresh();
    } catch (issue) {
      setError(errorMessage(issue));
    } finally {
      setBusy(null);
    }
  }

  if (disabledReason) {
    return <span className="text-xs text-ink-soft">{disabledReason}</span>;
  }

  return (
    <div className="w-full max-w-sm">
      <label className="block">
        <span className="eyebrow">Decision note (optional)</span>
        <input
          value={note}
          onChange={(event) => setNote(event.target.value)}
          maxLength={500}
          className="mt-1 w-full border border-line bg-ivory px-2 py-1 text-xs"
        />
      </label>
      <div className="mt-2 flex gap-2">
        <button
          type="button"
          onClick={() => decide("approve")}
          disabled={busy !== null}
          className="border border-ink px-3 py-1 text-xs uppercase tracking-wider hover:bg-ink hover:text-ivory disabled:opacity-50"
        >
          {busy === "approve" ? "Approving…" : "Approve"}
        </button>
        <button
          type="button"
          onClick={() => decide("reject")}
          disabled={busy !== null}
          className="border border-line px-3 py-1 text-xs uppercase tracking-wider hover:border-clay hover:text-clay-dark disabled:opacity-50"
        >
          {busy === "reject" ? "Rejecting…" : "Reject"}
        </button>
      </div>
      {error ? (
        <p role="alert" className="mt-1 text-xs text-clay-dark">
          {error}
        </p>
      ) : null}
    </div>
  );
}
