"use client";

import { useState } from "react";
import Link from "next/link";
import { api, errorMessage } from "@/lib/client/api";
import { Icon } from "@/components/ui/icons";

interface StartedRecovery {
  challenge: string;
  expiresAt: string;
  expiresInSeconds: number;
}

/**
 * Staff password recovery. No email code is sent: the account enters a code
 * from its authenticator app (or one recovery code), then a new password.
 */
export function AdminForgotPasswordForm() {
  const [step, setStep] = useState<"email" | "reset" | "done">("email");
  const [email, setEmail] = useState("");
  const [challenge, setChallenge] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [state, setState] = useState<"idle" | "working">("idle");
  const [error, setError] = useState<string | null>(null);

  async function startRecovery(event: React.FormEvent) {
    event.preventDefault();
    setState("working");
    setError(null);
    try {
      const started = await api<StartedRecovery>("/api/v1/auth/admin/forgot-password", {
        method: "POST",
        body: { email },
      });
      setChallenge(started.challenge);
      setCode("");
      setPassword("");
      setConfirm("");
      setStep("reset");
    } catch (issue) {
      setError(errorMessage(issue));
    } finally {
      setState("idle");
    }
  }

  async function finishRecovery(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    if (password !== confirm) {
      setError("The two passwords do not match.");
      return;
    }
    setState("working");
    try {
      await api("/api/v1/auth/admin/reset-password", {
        method: "POST",
        body: { challenge, code, newPassword: password },
      });
      setStep("done");
    } catch (issue) {
      setError(errorMessage(issue));
    } finally {
      setState("idle");
    }
  }

  if (step === "done") {
    return (
      <div className="space-y-4">
        <div className="flex items-start gap-3 border border-sage/50 bg-sage/10 px-4 py-3">
          <Icon name="check" size={18} className="mt-0.5 shrink-0 text-[#9db08f]" />
          <p className="text-sm text-ivory">
            Your password has been updated. Every other device has been signed out.
          </p>
        </div>
        <Link
          href="/admin/login"
          className="flex w-full items-center justify-center gap-2 bg-ink px-6 py-3 text-sm font-medium text-ivory transition-colors hover:bg-clay-dark"
        >
          <Icon name="arrow-right" size={16} />
          Go to staff sign-in
        </Link>
      </div>
    );
  }

  const fieldClass =
    "mt-1 block w-full border border-line bg-ivory px-3 py-2.5 text-sm outline-none transition-colors focus:border-clay";

  if (step === "reset") {
    return (
      <form onSubmit={finishRecovery} className="space-y-4" noValidate>
        <p className="text-sm text-ink-soft">
          Open your authenticator app and enter the 6-digit code for Ember &amp; Wick, or enter one of your
          recovery codes. Then choose a new password.
        </p>

        <div>
          <label htmlFor="admin-reset-code" className="eyebrow">
            Authenticator or recovery code
          </label>
          <input
            id="admin-reset-code"
            name="code"
            autoComplete="one-time-code"
            autoFocus
            required
            maxLength={12}
            value={code}
            onChange={(event) => setCode(event.target.value.replace(/\s/g, "").slice(0, 12))}
            className="mt-1 block w-full border border-line bg-ivory px-3 py-3 text-center text-xl tracking-[0.4em]"
          />
        </div>

        <div>
          <label htmlFor="admin-reset-password" className="eyebrow">
            New password
          </label>
          <input
            id="admin-reset-password"
            name="password"
            type="password"
            autoComplete="new-password"
            required
            minLength={8}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            className={fieldClass}
          />
          <p className="mt-1 text-xs text-ink-soft">At least 8 characters, with a letter and a number.</p>
        </div>

        <div>
          <label htmlFor="admin-reset-confirm" className="eyebrow">
            Confirm new password
          </label>
          <input
            id="admin-reset-confirm"
            name="confirm"
            type="password"
            autoComplete="new-password"
            required
            value={confirm}
            onChange={(event) => setConfirm(event.target.value)}
            className={fieldClass}
          />
        </div>

        {error ? (
          <p role="alert" className="border border-clay/40 bg-clay/5 px-3 py-2 text-sm text-clay-dark">
            {error}
          </p>
        ) : null}

        <button
          type="submit"
          disabled={state === "working" || code.trim().length < 6}
          className="flex w-full items-center justify-center gap-2 bg-ink px-6 py-3 text-sm font-medium text-ivory transition-colors hover:bg-clay-dark disabled:opacity-50"
        >
          <Icon name="lock" size={16} />
          {state === "working" ? "Updating…" : "Update password"}
        </button>

        <button
          type="button"
          onClick={() => {
            setStep("email");
            setChallenge("");
            setCode("");
            setPassword("");
            setConfirm("");
            setError(null);
          }}
          className="w-full text-center text-xs text-ink-soft underline underline-offset-4 hover:text-ink"
        >
          Start again
        </button>
      </form>
    );
  }

  return (
    <form onSubmit={startRecovery} className="space-y-4" noValidate>
      <div>
        <label htmlFor="admin-reset-email" className="eyebrow">
          Staff email
        </label>
        <div className="relative">
          <Icon name="mail" size={16} className="pointer-events-none absolute left-3 top-1/2 mt-0.5 -translate-y-1/2 text-ink-soft" />
          <input
            id="admin-reset-email"
            name="email"
            type="email"
            autoComplete="username"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            className="mt-1 block w-full border border-line bg-ivory py-2.5 pl-10 pr-3 text-sm outline-none transition-colors focus:border-clay"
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
        <Icon name="shield" size={16} />
        {state === "working" ? "Please wait…" : "Continue"}
      </button>

      <p className="text-xs text-ink-soft">
        No email code is sent. Staff accounts use the authenticator app to confirm a new password.
      </p>

      <p className="text-center text-xs text-ink-soft">
        Remembered it?{" "}
        <Link href="/admin/login" className="text-clay underline underline-offset-4">
          Staff sign-in
        </Link>
      </p>
    </form>
  );
}
