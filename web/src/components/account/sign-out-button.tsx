"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { api, errorMessage } from "@/lib/client/api";

export function SignOutButton({
  variant = "button",
  tone = "light",
}: {
  variant?: "button" | "link";
  /** "dark" is for the storefront's dark surfaces; "light" is the admin panel. */
  tone?: "light" | "dark";
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function signOut() {
    setBusy(true);
    setError(null);
    try {
      await api("/api/v1/auth/logout", { method: "POST" });
      router.replace("/");
      router.refresh();
    } catch (issue) {
      setError(errorMessage(issue));
      setBusy(false);
    }
  }

  if (variant === "link") {
    const idle =
      tone === "dark"
        ? "text-sand/70 hover:border-ivory/12 hover:text-ivory"
        : "text-ink-soft hover:border-line hover:text-ink";
    return (
      <div>
        <button
          type="button"
          onClick={signOut}
          disabled={busy}
          className={`flex w-full items-center border-l-2 border-transparent py-1 pl-3 text-left transition-colors disabled:opacity-50 ${idle}`}
        >
          {busy ? "Signing out…" : "Logout"}
        </button>
        {error ? (
          <p role="alert" className={`mt-1 pl-3 text-xs ${tone === "dark" ? "text-[#f0a07a]" : "text-clay-dark"}`}>
            {error}
          </p>
        ) : null}
      </div>
    );
  }

  return (
    <div>
      <button
        type="button"
        onClick={signOut}
        disabled={busy}
        className="border border-line px-5 py-2.5 text-sm hover:border-ink disabled:opacity-50"
      >
        {busy ? "Signing out…" : "Sign out"}
      </button>
      {error ? <p role="alert" className="mt-2 text-xs text-clay-dark">{error}</p> : null}
    </div>
  );
}
