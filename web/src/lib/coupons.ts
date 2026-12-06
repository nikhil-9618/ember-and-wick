/**
 * Per-customer coupon limit (EW-10).
 *
 * `null` means the coupon has no per-customer cap. The limit is checked again
 * inside the order transaction, so this read-time check and the write-time check
 * must agree.
 */
export function couponLimitReached(used: number, perCustomerLimit: number | null): boolean {
  return perCustomerLimit !== null && used >= perCustomerLimit;
}
