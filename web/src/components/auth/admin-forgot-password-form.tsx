"use client";

import { useState } from "react";
import Link from "next/link";
import { api, errorMessage } from "@/lib/client/api";
import { Icon } from "@/components/ui/icons";

interface StartedRecovery {
  challengeId: string;
  email: string;
  expiresAt: string;
  expiresInSeconds: number;
}

/**
 * Staff password recovery. A 6-digit code goes to the staff email; the code and
 * a new password finish the reset. No authenticator app is needed.
 */
export function AdminForgotPasswordForm() {
  const [step, setStep] = useState<"email" | "reset" | "done">("email");
  const [email, setEmail] = useState("");
  const [challengeId, setChallengeId] = useState("");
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
      setEmail(started.email);
      setChallengeId(started.challengeId);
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
        body: { challengeId, code, newPassword: password },
      });
      setStep("done");
    } catch (issue) {
      setError(errorMessage(issue));
    } finally {
      setState("idle");
    }
  }

  function startAgain() {
    setStep("email");
    setChallengeId("");
    setCode("");
    setPassword("");
    setConfirm("");
    setError(null);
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
          Enter the 6-digit code sent to <span className="text-ink">{email || "your staff email"}</span>, then choose a
          new password.
        </p>

        <div>
          <label htmlFor="admin-reset-code" className="eyebrow">
            Reset code
          </label>
          <input
            id="admin-reset-code"
            name="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            autoFocus
            required
            maxLength={6}
            value={code}
            onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
            className="mt-1 block w-full border border-line bg-ivory px-3 py-3 text-center text-xl tracking-[0.5em]"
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
          disabled={state === "working" || code.length !== 6}
          className="flex w-full items-center justify-center gap-2 bg-ink px-6 py-3 text-sm font-medium text-ivory transition-colors hover:bg-clay-dark disabled:opacity-50"
        >
          <Icon name="lock" size={16} />
          {state === "working" ? "Updating…" : "Update password"}
        </button>

        <button
          type="button"
          onClick={startAgain}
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
        <Icon name="mail" size={16} />
        {state === "working" ? "Sending…" : "Email me a reset code"}
      </button>

      <p className="text-xs text-ink-soft">
        A 6-digit code goes to your staff email and expires in 10 minutes. If an account exists for the address, you
        will receive one.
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
