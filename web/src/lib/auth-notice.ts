/**
 * Why a signed-out visitor was sent to sign in.
 *
 * The reason travels in the `reason` query parameter, so the sign-in page can
 * say what the visitor was doing instead of showing a bare form. Only reasons
 * in this list are used; anything else is ignored.
 */
const NOTICES = {
  cart: {
    title: "Sign in to add to your cart",
    body: "Your cart is saved to your account, so we need to know who you are. After you sign in, we will take you back to the product.",
  },
  wishlist: {
    title: "Sign in to save to your wishlist",
    body: "Your wishlist is saved to your account. After you sign in, we will take you back to the product.",
  },
} as const;

export type AuthReason = keyof typeof NOTICES;

export function authNotice(reason: string | undefined) {
  if (!reason || !(reason in NOTICES)) return null;
  return NOTICES[reason as AuthReason];
}
