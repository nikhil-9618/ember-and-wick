"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { api, errorMessage } from "@/lib/client/api";
import { Icon } from "@/components/ui/icons";

interface Props {
  target: string;
}

interface Challenge {
  challenge: string;
  expiresAt: string;
  enrolmentRequired: boolean;
  secret?: string;
  otpauthUri?: string;
}

interface FinishResponse {
  recoveryCodes: string[] | null;
}

/**
 * Staff sign-in. Password first, then the authenticator. An account with no
 * authenticator must add one before it gets a session, so one password is never
 * enough inside the panel.
 */
export function AdminLoginForm({ target }: Props) {
  const router = useRouter();
  const [step, setStep] = useState<"credentials" | "code" | "recovery">("credentials");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [challenge, setChallenge] = useState<Challenge | null>(null);
  const [codes, setCodes] = useState<string[]>([]);
  const [state, setState] = useState<"idle" | "working">("idle");
  const [error, setError] = useState<string | null>(null);

  async function submitPassword(event: React.FormEvent) {
    event.preventDefault();
    setState("working");
    setError(null);
    try {
      const result = await api<Challenge & { secondFactorRequired: boolean }>(
        "/api/v1/auth/admin/login",
        { method: "POST", body: { email, password } },
      );
      if (result.secondFactorRequired) {
        setChallenge(result);
        setCode("");
        setStep("code");
        return;
      }
      router.replace(target);
      router.refresh();
    } catch (issue) {
      setError(errorMessage(issue));
    } finally {
      setState("idle");
    }
  }

  async function submitCode(event: React.FormEvent) {
    event.preventDefault();
    if (!challenge) return;
    setState("working");
    setError(null);
    try {
      const result = await api<FinishResponse>("/api/v1/auth/admin/login/totp", {
        method: "POST",
        body: { challenge: challenge.challenge, code },
      });
      if (result.recoveryCodes && result.recoveryCodes.length > 0) {
        setCodes(result.recoveryCodes);
        setStep("recovery");
        return;
      }
      router.replace(target);
      router.refresh();
    } catch (issue) {
      setError(errorMessage(issue));
      setState("idle");
    }
  }

  if (step === "recovery") {
    return (
      <div className="border border-sage/40 bg-sage/5 p-4 text-sm">
        <p className="font-medium">The authenticator is on. Save these recovery codes now.</p>
        <p className="mt-1 text-ink-soft">Each code works once if the phone is lost. They are not shown again.</p>
        <ul className="mt-3 grid grid-cols-2 gap-1 font-mono text-sm">
          {codes.map((value) => (
            <li key={value}>{value}</li>
          ))}
        </ul>
        <button
          type="button"
          onClick={() => {
            router.replace(target);
            router.refresh();
          }}
          className="mt-4 bg-ink px-4 py-2 text-sm text-ivory hover:bg-clay-dark"
        >
          I have saved the codes
        </button>
      </div>
    );
  }

  if (step === "code" && challenge) {
    const enrolling = challenge.enrolmentRequired;
    return (
      <form onSubmit={submitCode} className="space-y-4" noValidate>
        <div className="flex items-start gap-3">
          <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center border border-line bg-sand/40 text-clay">
            <Icon name="shield" size={18} />
          </span>
          <div>
            <p className="eyebrow">Step 2 of 2 · {enrolling ? "Set up your authenticator" : "Authenticator code"}</p>
            <p className="mt-2 text-sm text-ink-soft">
              {enrolling
                ? "Staff accounts must use a second factor. Add this key to Google Authenticator, Authy or 1Password with “Enter a setup key”, then type the 6-digit code it shows."
                : "Open your authenticator app and enter the 6-digit code for Ember & Wick. If the phone is lost, enter one of your recovery codes instead."}
            </p>
          </div>
        </div>

        {enrolling && challenge.secret ? (
          <>
            <code className="block break-all border border-line bg-sand/30 p-2 font-mono text-xs">
              {challenge.secret}
            </code>
            {challenge.otpauthUri ? (
              <p className="break-all text-xs text-ink-soft">{challenge.otpauthUri}</p>
            ) : null}
          </>
        ) : null}

        <div>
          <label htmlFor="admin-factor" className="eyebrow">
            {enrolling ? "6-digit code from the app" : "Authenticator or recovery code"}
          </label>
          <input
            id="admin-factor"
            name="factor"
            autoComplete="one-time-code"
            autoFocus
            required
            maxLength={12}
            value={code}
            onChange={(event) => setCode(event.target.value.replace(/\s/g, "").slice(0, 12))}
            className="mt-1 block w-full border border-line bg-ivory px-3 py-3 text-center text-xl tracking-[0.4em]"
            aria-invalid={Boolean(error)}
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
          <Icon name="check" size={16} />
          {state === "working" ? "Checking…" : enrolling ? "Turn on and sign in" : "Finish signing in"}
        </button>

        <button
          type="button"
          onClick={() => {
            setStep("credentials");
            setChallenge(null);
            setCode("");
            setError(null);
          }}
          className="w-full text-center text-xs text-ink-soft underline underline-offset-4 hover:text-ink"
        >
          Start again
        </button>
      </form>
    );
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
