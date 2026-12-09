"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { api, errorMessage } from "@/lib/client/api";
import { Icon } from "@/components/ui/icons";

interface Props {
  enabled: boolean;
  pending: boolean;
  recoveryCodesLeft: number;
  enabledAt: string | null;
}

interface SetupResponse {
  secret: string;
  uri: string;
}

interface ConfirmResponse {
  enabled: boolean;
  enabledAt: string;
  recoveryCodes: string[];
}

/**
 * Staff second factor, on the Settings page.
 *
 * The key is shown once for the authenticator app; the recovery codes are shown
 * once when the factor turns on. No secret is ever put in a URL, so a shared
 * screenshot of the page never carries one.
 */
export function TotpPanel({ enabled, pending, recoveryCodesLeft, enabledAt }: Props) {
  const router = useRouter();
  const [setup, setSetup] = useState<SetupResponse | null>(null);
  const [codes, setCodes] = useState<string[] | null>(null);
  const [code, setCode] = useState("");
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function start() {
    setWorking(true);
    setError(null);
    try {
      const result = await api<SetupResponse>("/api/v1/auth/totp", { method: "POST" });
      setSetup(result);
      setCode("");
    } catch (issue) {
      setError(errorMessage(issue));
    } finally {
      setWorking(false);
    }
  }

  async function confirm(event: React.FormEvent) {
    event.preventDefault();
    setWorking(true);
    setError(null);
    try {
      const result = await api<ConfirmResponse>("/api/v1/auth/totp", {
        method: "PUT",
        body: { code },
      });
      setSetup(null);
      setCodes(result.recoveryCodes);
      setCode("");
    } catch (issue) {
      setError(errorMessage(issue));
    } finally {
      setWorking(false);
    }
  }

  async function disable(event: React.FormEvent) {
    event.preventDefault();
    setWorking(true);
    setError(null);
    try {
      await api("/api/v1/auth/totp", { method: "DELETE", body: { code } });
      setCode("");
      router.refresh();
    } catch (issue) {
      setError(errorMessage(issue));
    } finally {
      setWorking(false);
    }
  }

  if (codes) {
    return (
      <div className="mt-3 border border-sage/40 bg-sage/5 p-4 text-sm">
        <p className="font-medium">The authenticator is on. Save these recovery codes now.</p>
        <p className="mt-1 text-ink-soft">
          Each code works once, if the phone is lost. They are not shown again.
        </p>
        <ul className="mt-3 grid grid-cols-2 gap-1 font-mono text-sm">
          {codes.map((value) => (
            <li key={value}>{value}</li>
          ))}
        </ul>
        <button
          type="button"
          onClick={() => {
            setCodes(null);
            router.refresh();
          }}
          className="mt-4 bg-ink px-4 py-2 text-sm text-ivory hover:bg-clay-dark"
        >
          I have saved the codes
        </button>
      </div>
    );
  }

  if (setup) {
    return (
      <form onSubmit={confirm} className="mt-3 border border-line p-4 text-sm">
        <p className="font-medium">Add this key to your authenticator app.</p>
        <p className="mt-1 text-ink-soft">
          In Google Authenticator, Authy or 1Password, choose “Enter a setup key”, then type the name
          Ember &amp; Wick and this key:
        </p>
        <code className="mt-2 block break-all border border-line bg-sand/30 p-2 font-mono text-xs">
          {setup.secret}
        </code>
        <p className="mt-2 break-all text-xs text-ink-soft">{setup.uri}</p>
        <label className="mt-4 block">
          <span className="eyebrow">6-digit code from the app</span>
          <input
            value={code}
            onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
            inputMode="numeric"
            autoComplete="one-time-code"
            className="mt-1 w-32 border border-line bg-ivory px-3 py-2 text-center tracking-[0.3em]"
          />
        </label>
        {error ? <p className="mt-2 text-clay-dark">{error}</p> : null}
        <div className="mt-3 flex items-center gap-3">
          <button
            type="submit"
            disabled={working || code.length !== 6}
            className="bg-ink px-4 py-2 text-ivory hover:bg-clay-dark disabled:opacity-50"
          >
            {working ? "Checking…" : "Turn on"}
          </button>
          <button
            type="button"
            onClick={() => {
              setSetup(null);
              setError(null);
            }}
            className="text-xs text-ink-soft underline underline-offset-4"
          >
            Cancel
          </button>
        </div>
      </form>
    );
  }

  if (enabled) {
    return (
      <form onSubmit={disable} className="mt-2">
        <p className="text-sm text-sage">
          On{enabledAt ? ` since ${new Date(enabledAt).toLocaleDateString()}` : ""} · {recoveryCodesLeft}{" "}
          recovery code{recoveryCodesLeft === 1 ? "" : "s"} left
        </p>
        <label className="mt-3 block max-w-sm">
          <span className="eyebrow">Turn off — enter a current code or a recovery code</span>
          <input
            value={code}
            onChange={(event) => setCode(event.target.value.slice(0, 12))}
            className="mt-1 w-full border border-line bg-ivory px-3 py-2 text-sm"
          />
        </label>
        {error ? <p className="mt-2 text-sm text-clay-dark">{error}</p> : null}
        <button
          type="submit"
          disabled={working || code.trim().length < 6}
          className="mt-3 border border-clay/60 px-4 py-2 text-sm text-clay-dark hover:bg-clay/10 disabled:opacity-50"
        >
          {working ? "Checking…" : "Turn off second factor"}
        </button>
      </form>
    );
  }

  return (
    <div className="mt-2">
      <p className="text-sm text-clay-dark">
        <Icon name="shield" size={14} className="mr-1 inline" />
        {pending
          ? "Setup was started but no code confirmed it. Start again to get a new key."
          : "Off. A password alone signs in to this account."}
      </p>
      {error ? <p className="mt-2 text-sm text-clay-dark">{error}</p> : null}
      <button
        type="button"
        onClick={start}
        disabled={working}
        className="mt-3 bg-ink px-4 py-2 text-sm text-ivory hover:bg-clay-dark disabled:opacity-50"
      >
        {working ? "Preparing…" : "Set up authenticator app"}
      </button>
    </div>
  );
}
