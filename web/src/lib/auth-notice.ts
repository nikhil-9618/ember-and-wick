/**
 * Why a signed-out visitor was sent to sign in.
 *
 * The reason travels in the `reason` query parameter, so the sign-in page can
 * say what the visitor was doing instead of showing a bare form. Only reasons
 * in this list are used; anything else is ignored.
 */
const NOTICES = {
  cart: {
    title: "Your cart needs an account",
    body: "Your cart is saved to your account, so we need to know who you are. Sign in or create an account, and we will take you back to the product.",
  },
  wishlist: {
    title: "Your wishlist needs an account",
    body: "Your wishlist is saved to your account. Sign in or create an account, and we will take you back to the product.",
  },
} as const;

export type AuthReason = keyof typeof NOTICES;

export function authNotice(reason: string | undefined) {
  if (!reason || !(reason in NOTICES)) return null;
  return NOTICES[reason as AuthReason];
}
