import { describe, expect, it } from "vitest";
import {
  base32Decode,
  base32Encode,
  generateRecoveryCodes,
  generateTotpSecret,
  normaliseRecoveryCode,
  otpauthUri,
  RECOVERY_CODE_COUNT,
  TOTP_SECRET_BYTES,
  TOTP_STEP_SECONDS,
  totpAt,
  verifyTotpCode,
} from "./totp";

/** The key from the RFC 6238 test appendix: ASCII "12345678901234567890". */
const RFC_SECRET = base32Encode(new TextEncoder().encode("12345678901234567890"));

describe("base32", () => {
  it("round-trips arbitrary bytes", () => {
    const bytes = new Uint8Array([0, 1, 2, 250, 251, 255, 42]);
    expect([...base32Decode(base32Encode(bytes))]).toEqual([...bytes]);
  });

  it("ignores the spacing and padding an app copy-paste brings", () => {
    const bytes = new Uint8Array([9, 8, 7, 6, 5]);
    const encoded = base32Encode(bytes);
    const spaced = `${encoded.slice(0, 4)} ${encoded.slice(4).toLowerCase()}===`;
    expect([...base32Decode(spaced)]).toEqual([...bytes]);
  });
});

describe("totpAt", () => {
  it("matches the RFC 6238 SHA-1 vectors", async () => {
    const vectors: Array<[number, string]> = [
      [59, "287082"],
      [1111111109, "081804"],
      [1111111111, "050471"],
      [1234567890, "005924"],
      [2000000000, "279037"],
      [20000000000, "353130"],
    ];
    for (const [seconds, expected] of vectors) {
      expect(await totpAt(RFC_SECRET, seconds * 1000)).toBe(expected);
    }
  });

  it("changes with the 30-second step", async () => {
    const at = 1_700_000_000_000;
    const first = await totpAt(RFC_SECRET, at);
    const next = await totpAt(RFC_SECRET, at + TOTP_STEP_SECONDS * 1000);
    expect(first).not.toBe(next);
  });
});

describe("verifyTotpCode", () => {
  const at = 1_700_000_000_000;

  it("accepts the current code and one step either side", async () => {
    const code = await totpAt(RFC_SECRET, at);
    expect(await verifyTotpCode(RFC_SECRET, code, at)).toBe(true);
    expect(await verifyTotpCode(RFC_SECRET, code, at + TOTP_STEP_SECONDS * 1000)).toBe(true);
    expect(await verifyTotpCode(RFC_SECRET, code, at - TOTP_STEP_SECONDS * 1000)).toBe(true);
  });

  it("rejects a code from outside the window", async () => {
    const code = await totpAt(RFC_SECRET, at);
    expect(await verifyTotpCode(RFC_SECRET, code, at + 3 * TOTP_STEP_SECONDS * 1000)).toBe(false);
  });

  it("rejects anything that is not six digits", async () => {
    expect(await verifyTotpCode(RFC_SECRET, "12345", at)).toBe(false);
    expect(await verifyTotpCode(RFC_SECRET, "1234567", at)).toBe(false);
    expect(await verifyTotpCode(RFC_SECRET, "abcdef", at)).toBe(false);
    expect(await verifyTotpCode(RFC_SECRET, "", at)).toBe(false);
  });
});

describe("generateTotpSecret", () => {
  it("makes a 20-byte base32 key that is different every time", () => {
    const first = generateTotpSecret();
    const second = generateTotpSecret();
    expect(first).not.toBe(second);
    expect(first).toMatch(/^[A-Z2-7]{32}$/);
    expect(base32Decode(first).length).toBe(TOTP_SECRET_BYTES);
  });
});

describe("otpauthUri", () => {
  it("carries the key, the issuer and the 30-second 6-digit settings", () => {
    const uri = otpauthUri({ secret: "JBSWY3DPEHPK3PXP", account: "owner@emberandwick.in", issuer: "Ember & Wick" });
    expect(uri.startsWith("otpauth://totp/Ember%20%26%20Wick:owner%40emberandwick.in?")).toBe(true);
    const params = new URL(uri.replace("otpauth://totp/", "https://totp/")).searchParams;
    expect(params.get("secret")).toBe("JBSWY3DPEHPK3PXP");
    expect(params.get("issuer")).toBe("Ember & Wick");
    expect(params.get("digits")).toBe("6");
    expect(params.get("period")).toBe("30");
    expect(params.get("algorithm")).toBe("SHA1");
  });
});

describe("recovery codes", () => {
  it("makes eight unique readable codes", () => {
    const codes = generateRecoveryCodes();
    expect(codes).toHaveLength(RECOVERY_CODE_COUNT);
    expect(new Set(codes).size).toBe(RECOVERY_CODE_COUNT);
    for (const code of codes) expect(code).toMatch(/^[A-Z2-7]{5}-[A-Z2-7]{5}$/);
  });

  it("normalises what a person types", () => {
    expect(normaliseRecoveryCode(" ab1c2-de3f4 ")).toBe("AB1C2DE3F4");
    expect(normaliseRecoveryCode("ab1c2de3f4")).toBe("AB1C2DE3F4");
  });
});
