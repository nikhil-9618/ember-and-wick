"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { api, errorMessage } from "@/lib/client/api";

/** Asks for confirmation, then calls an admin DELETE endpoint and refreshes the list. */
export function DeleteButton({
  endpoint,
  confirmText,
  label = "Delete",
}: {
  endpoint: string;
  confirmText: string;
  label?: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function remove() {
    if (!window.confirm(confirmText)) return;
    setBusy(true);
    setError(null);
    try {
      await api(endpoint, { method: "DELETE" });
      router.refresh();
    } catch (issue) {
      setError(errorMessage(issue));
    } finally {
      setBusy(false);
    }
  }

  return (
    <span className="inline-flex items-center gap-2">
      <button
        type="button"
        onClick={remove}
        disabled={busy}
        className="border border-clay/50 px-2.5 py-1 text-[0.625rem] uppercase tracking-wider text-clay-dark hover:border-clay disabled:opacity-50"
      >
        {busy ? "Deleting…" : label}
      </button>
      {error ? <span className="text-xs text-clay-dark">{error}</span> : null}
    </span>
  );
}
