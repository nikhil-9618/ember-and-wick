"use client";

import { useState } from "react";
import { api, errorMessage } from "@/lib/client/api";

/** Online application form for one open role. */
export function CareersApplyForm({ jobId, jobTitle }: { jobId: string; jobTitle: string }) {
  const [values, setValues] = useState({ name: "", email: "", phone: "", portfolioUrl: "", coverLetter: "" });
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState<string | null>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setState("sending");
    setError(null);
    try {
      await api("/api/v1/careers/apply", { method: "POST", body: { jobId, ...values } });
      setState("sent");
    } catch (issue) {
      setError(errorMessage(issue));
      setState("idle");
    }
  }

  if (state === "sent") {
    return (
      <div className="border border-sage/50 bg-sage/10 p-6">
        <p className="text-lg">Thank you for applying.</p>
        <p className="mt-2 text-sm text-sand/70">
          We have your application for {jobTitle}. If your experience fits, we will write to you within five
          business days.
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-4 border border-ivory/12 p-6">
      <h2 className="text-xl">Apply for this role</h2>
      {error ? (
        <p role="alert" className="border border-clay/50 bg-clay/10 px-3 py-2 text-sm text-[#f0b790]">
          {error}
        </p>
      ) : null}
      <label className="block">
        <span className="eyebrow">Your name</span>
        <input
          required
          minLength={2}
          maxLength={80}
          value={values.name}
          onChange={(event) => setValues({ ...values, name: event.target.value })}
          autoComplete="name"
          className="mt-1 w-full border border-ivory/25 bg-[#171310] px-3 py-2.5 text-sm"
        />
      </label>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block">
          <span className="eyebrow">Email</span>
          <input
            required
            type="email"
            value={values.email}
            onChange={(event) => setValues({ ...values, email: event.target.value })}
            autoComplete="email"
            className="mt-1 w-full border border-ivory/25 bg-[#171310] px-3 py-2.5 text-sm"
          />
        </label>
        <label className="block">
          <span className="eyebrow">Phone</span>
          <input
            required
            type="tel"
            pattern="[0-9+\-\s()]{7,20}"
            value={values.phone}
            onChange={(event) => setValues({ ...values, phone: event.target.value })}
            autoComplete="tel"
            className="mt-1 w-full border border-ivory/25 bg-[#171310] px-3 py-2.5 text-sm"
          />
        </label>
      </div>
      <label className="block">
        <span className="eyebrow">Portfolio or LinkedIn link (optional)</span>
        <input
          type="url"
          placeholder="https://"
          value={values.portfolioUrl}
          onChange={(event) => setValues({ ...values, portfolioUrl: event.target.value })}
          className="mt-1 w-full border border-ivory/25 bg-[#171310] px-3 py-2.5 text-sm"
        />
      </label>
      <label className="block">
        <span className="eyebrow">Why this role?</span>
        <textarea
          required
          minLength={20}
          maxLength={3000}
          rows={5}
          value={values.coverLetter}
          onChange={(event) => setValues({ ...values, coverLetter: event.target.value })}
          className="mt-1 w-full border border-ivory/25 bg-[#171310] px-3 py-2.5 text-sm"
        />
      </label>
      <button
        type="submit"
        disabled={state === "sending"}
        className="bg-ivory px-6 py-3 text-sm text-ink hover:bg-sand disabled:opacity-60"
      >
        {state === "sending" ? "Sending…" : "Send application"}
      </button>
    </form>
  );
}
