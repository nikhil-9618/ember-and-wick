import { describe, expect, it } from "vitest";
import { safeNext } from "./redirect";

describe("safeNext", () => {
  it("keeps an in-app path", () => {
    expect(safeNext("/account/orders")).toBe("/account/orders");
    expect(safeNext("/admin?tab=staff")).toBe("/admin?tab=staff");
    expect(safeNext("/products/amber-rosewood#reviews")).toBe("/products/amber-rosewood#reviews");
  });

  it("rejects schemes and other origins", () => {
    expect(safeNext("https://evil.example")).toBe("/account");
    expect(safeNext("http://evil.example/login")).toBe("/account");
    expect(safeNext("//evil.example")).toBe("/account");
    expect(safeNext("/\\evil.example")).toBe("/account");
    expect(safeNext("/\\/evil.example")).toBe("/account");
    expect(safeNext("\\\\evil.example")).toBe("/account");
    expect(safeNext("javascript:alert(1)")).toBe("/account");
  });

  it("falls back for empty, relative and oversized values", () => {
    expect(safeNext(null)).toBe("/account");
    expect(safeNext("")).toBe("/account");
    expect(safeNext("account")).toBe("/account");
    expect(safeNext(`/${"a".repeat(600)}`)).toBe("/account");
    expect(safeNext(undefined, "/admin")).toBe("/admin");
  });

  it("does not turn a path with a colon into another origin", () => {
    expect(safeNext("/redirect?to=https://evil.example")).toBe("/redirect?to=https://evil.example");
    expect(safeNext("/a:b")).toBe("/a:b");
  });
});
