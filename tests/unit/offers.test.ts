import { describe, expect, it } from "vitest";
import { countdown, fromMeta, XMAS_UNLOCK, xmasUnlockOn } from "../../src/lib/offers";

describe("Christmas unlock", () => {
  it("is for visitors from our Facebook and Instagram ads", () => {
    expect(fromMeta("?utm_source=fb&utm_medium=paid&utm_content=vintage-heritage")).toBe(true);
    expect(fromMeta("?utm_source=ig")).toBe(true);
    expect(fromMeta("?fbclid=abc123")).toBe(true);
    expect(fromMeta("?utm_source=google&utm_medium=cpc")).toBe(false);
    expect(fromMeta("")).toBe(false);
  });

  it("ends at the Christmas print cut-off, when the Stripe code expires", () => {
    expect(XMAS_UNLOCK.ends).toBe("2026-12-17T00:00:00Z");
    expect(xmasUnlockOn(Date.parse("2026-12-16T23:59:00Z"))).toBe(true);
    expect(xmasUnlockOn(Date.parse("2026-12-17T00:00:00Z"))).toBe(false);
  });
});

describe("offer countdown", () => {
  const o = (ms: number) => ({ code: "X", pct: 10, expiresAt: new Date(ms).toISOString() });
  const now = Date.parse("2026-12-14T12:00:00Z");
  it("reads well for an hour or for days", () => {
    expect(countdown(o(now + 125_000), now)).toBe("2:05");
    expect(countdown(o(now + (3 * 3600 + 20 * 60) * 1000), now)).toBe("3h 20m");
    expect(countdown(o(Date.parse(XMAS_UNLOCK.ends)), now)).toBe("2d 12h");
    expect(countdown(o(now - 1000), now)).toBe("0:00");
  });
});
