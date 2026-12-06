/**
 * Webhook retry policy (EW-05).
 *
 * A provider retry of an event that already settled (`processed` or `ignored`)
 * is a duplicate and must not be reprocessed. A `failed` or never-processed
 * event is retried instead of being silently dropped as a duplicate.
 */
export type WebhookEventDisposition = "ignore" | "retry";

export function webhookEventDisposition(
  existing: { status: string } | null,
): WebhookEventDisposition {
  if (!existing) return "retry";
  return existing.status === "processed" || existing.status === "ignored" ? "ignore" : "retry";
}
