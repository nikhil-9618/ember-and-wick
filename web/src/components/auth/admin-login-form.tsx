"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { api, errorMessage } from "@/lib/client/api";
import { Icon } from "@/components/ui/icons";

interface Props {
  target: string;
}

/**
 * Staff sign-in with email and password. A successful call sets the staff
 * session cookie, so the form goes straight to the requested admin page.
 */
export function AdminLoginForm({ target }: Props) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [state, setState] = useState<"idle" | "working">("idle");
  const [error, setError] = useState<string | null>(null);

  async function submitPassword(event: React.FormEvent) {
    event.preventDefault();
    setState("working");
    setError(null);
    try {
      await api("/api/v1/auth/admin/login", { method: "POST", body: { email, password } });
      router.replace(target);
      router.refresh();
    } catch (issue) {
      setError(errorMessage(issue));
    } finally {
      setState("idle");
    }
  }

  const fieldClass =
    "mt-1 block w-full border border-line bg-ivory py-2.5 pl-10 pr-3 text-sm outline-none transition-colors focus:border-clay";

  return (
    <form onSubmit={submitPassword} className="space-y-4" noValidate>
      <div>
        <label htmlFor="admin-email" className="eyebrow">
          Staff email
        </label>
        <div className="relative">
          <Icon name="mail" size={16} className="pointer-events-none absolute left-3 top-1/2 mt-0.5 -translate-y-1/2 text-ink-soft" />
          <input
            id="admin-email"
            name="email"
            type="email"
            autoComplete="username"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            className={fieldClass}
          />
        </div>
      </div>

      <div>
        <label htmlFor="admin-password" className="eyebrow">
          Password
        </label>
        <div className="relative">
          <Icon name="lock" size={16} className="pointer-events-none absolute left-3 top-1/2 mt-0.5 -translate-y-1/2 text-ink-soft" />
          <input
            id="admin-password"
            name="password"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            className={fieldClass}
          />
        </div>
      </div>

      {error ? (
        <p role="alert" className="border border-clay/40 bg-clay/5 px-3 py-2 text-sm text-clay-dark">
          {error}
        </p>
      ) : null}

      <button
        type="submit"
        disabled={state === "working"}
        className="flex w-full items-center justify-center gap-2 bg-ink px-6 py-3 text-sm font-medium text-ivory transition-colors hover:bg-clay-dark disabled:opacity-50"
      >
        <Icon name="arrow-right" size={16} />
        {state === "working" ? "Please wait…" : "Continue"}
      </button>

      <p className="text-center text-xs text-ink-soft">
        <Link href="/admin/forgot-password" className="text-clay underline underline-offset-4">
          Forgot your password?
        </Link>
      </p>

      <p className="text-center text-xs text-ink-soft">
        Staff accounts only. Ask a Super Admin for access.
      </p>
    </form>
  );
}
