"use client";

import { useState } from "react";
import { api, errorMessage } from "@/lib/client/api";

/**
 * Changes the signed-in staff account's password. The API checks the current
 * password and ends every other session, so a stolen cookie stops working.
 */
export function AdminPasswordPanel() {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [state, setState] = useState<"idle" | "saving" | "saved">("idle");
  const [error, setError] = useState<string | null>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    if (newPassword !== confirmPassword) {
      setError("The new passwords do not match.");
      return;
    }
    setState("saving");
    try {
      await api("/api/v1/auth/password", {
        method: "POST",
        body: { currentPassword, newPassword },
      });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setState("saved");
    } catch (issue) {
      setError(errorMessage(issue));
      setState("idle");
    }
  }

  return (
    <form onSubmit={submit} className="max-w-md space-y-4" noValidate>
      <label className="block">
        <span className="eyebrow">Current password</span>
        <input
          type="password"
          value={currentPassword}
          onChange={(event) => setCurrentPassword(event.target.value)}
          required
          autoComplete="current-password"
          className="mt-1 w-full border border-line bg-ivory px-3 py-2 text-sm"
        />
      </label>
      <label className="block">
        <span className="eyebrow">New password</span>
        <input
          type="password"
          value={newPassword}
          onChange={(event) => setNewPassword(event.target.value)}
          required
          minLength={8}
          autoComplete="new-password"
          className="mt-1 w-full border border-line bg-ivory px-3 py-2 text-sm"
        />
        <span className="mt-1 block text-xs text-ink-soft">
          At least 8 characters with a letter and a number. Other sessions end.
        </span>
      </label>
      <label className="block">
        <span className="eyebrow">Confirm new password</span>
        <input
          type="password"
          value={confirmPassword}
          onChange={(event) => setConfirmPassword(event.target.value)}
          required
          minLength={8}
          autoComplete="new-password"
          className="mt-1 w-full border border-line bg-ivory px-3 py-2 text-sm"
        />
      </label>
      {error ? (
        <p role="alert" className="border border-clay/40 bg-clay/5 px-3 py-2 text-sm text-clay-dark">
          {error}
        </p>
      ) : null}
      {state === "saved" ? (
        <p role="status" className="border border-sage/40 bg-sage/10 px-3 py-2 text-sm text-sage">
          Password updated. Other sessions ended.
        </p>
      ) : null}
      <button
        type="submit"
        disabled={state === "saving"}
        className="bg-ink px-4 py-2 text-sm text-ivory hover:bg-clay-dark disabled:opacity-50"
      >
        {state === "saving" ? "Updating…" : "Update password"}
      </button>
    </form>
  );
}
