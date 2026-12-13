"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { api, errorMessage } from "@/lib/client/api";
import { Icon } from "@/components/ui/icons";

interface Props {
  variantId: string;
  productSlug: string;
  productName: string;
  soldOut: boolean;
}

/**
 * Adds the default variant through the existing cart API. The cart is the same
 * one the storefront and checkout use — the experience page owns no cart.
 */
export function QuickAdd({ variantId, productSlug, productName, soldOut }: Props) {
  const router = useRouter();
  const [state, setState] = useState<"idle" | "adding" | "added">("idle");
  const [error, setError] = useState<string | null>(null);

  async function add() {
    if (soldOut) return;
    setState("adding");
    setError(null);
    try {
      await api("/api/v1/cart", { method: "POST", body: { variantId, quantity: 1 } });
      setState("added");
      router.refresh();
    } catch (issue) {
      const status = (issue as { status?: number }).status;
      if (status === 401) {
        // Send the visitor to sign in with a reason, so the page can explain
        // why, and bring them back to this product afterwards.
        router.push(`/login?next=${encodeURIComponent(`/products/${productSlug}`)}&reason=cart`);
        return;
      }
      setError(errorMessage(issue));
      setState("idle");
    }
  }

  return (
    <div>
      <button
        type="button"
        onClick={add}
        disabled={soldOut || state === "adding"}
        aria-label={soldOut ? `${productName} is sold out` : `Add ${productName} to cart`}
        className={`mt-4 inline-flex items-center gap-2 border border-ivory/30 px-4 py-2.5 text-[0.6875rem] uppercase tracking-[0.16em] text-ivory transition-colors hover:border-ivory hover:bg-ivory hover:text-ink disabled:cursor-not-allowed disabled:border-ivory/15 disabled:text-sand/40 disabled:hover:bg-transparent ${
          state === "added" ? "m-pop" : ""
        }`}
      >
        <Icon name={state === "added" ? "check" : "bag"} size={14} />
        {soldOut ? "Sold out" : state === "added" ? "Added to cart" : state === "adding" ? "Adding…" : "Add to cart"}
      </button>
      {error ? (
        <p role="alert" className="mt-2 text-xs text-[#f0a07a]">
          {error}
        </p>
      ) : null}
    </div>
  );
}
