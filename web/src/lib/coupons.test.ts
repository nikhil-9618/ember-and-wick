import { describe, expect, it } from "vitest";
import { couponLimitReached } from "./coupons";

describe("per-customer coupon limit", () => {
  it("has no cap when the limit is null", () => {
    expect(couponLimitReached(0, null)).toBe(false);
    expect(couponLimitReached(10_000, null)).toBe(false);
  });

  it("allows uses below the limit and refuses the use that reaches it", () => {
    expect(couponLimitReached(0, 1)).toBe(false);
    expect(couponLimitReached(1, 1)).toBe(true);
    expect(couponLimitReached(1, 2)).toBe(false);
    expect(couponLimitReached(2, 2)).toBe(true);
    expect(couponLimitReached(3, 2)).toBe(true);
  });

  it("treats a zero limit as already exhausted", () => {
    expect(couponLimitReached(0, 0)).toBe(true);
  });
});
