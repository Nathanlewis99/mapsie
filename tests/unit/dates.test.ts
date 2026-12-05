import { describe, expect, it } from "vitest";
import { parseIso, stopDateText, tripStart } from "../../src/lib/dates";

const s = (from?: string, to?: string, date?: string) => ({ from, to, date });

describe("stop dates", () => {
  it("only accepts real calendar dates", () => {
    expect(parseIso("2025-03-03")).toEqual({ y: 2025, m: 2, d: 3 });
    expect(parseIso("2025-02-30")).toBeNull();
    expect(parseIso("3 March")).toBeNull();
    expect(parseIso("")).toBeNull();
  });
  it("writes a range in each format", () => {
    const x = s("2025-03-03", "2025-03-09");
    expect(stopDateText(x, "short")).toBe("3–9 Mar");
    expect(stopDateText(x, "long")).toBe("3–9 March");
    expect(stopDateText(x, "full")).toBe("3–9 March 2025");
    expect(stopDateText(x, "month")).toBe("March 2025");
    expect(stopDateText(x, "numeric")).toBe("03/03/25 – 09/03/25");
    expect(stopDateText(x, "numeric-us")).toBe("03/03/25 – 03/09/25");
    expect(stopDateText(x, "nights")).toBe("6 nights");
    expect(stopDateText(x, "day", "2025-03-01")).toBe("Day 3–9");
  });
  it("handles ranges across months and years", () => {
    expect(stopDateText(s("2025-03-28", "2025-04-02"), "short")).toBe("28 Mar – 2 Apr");
    expect(stopDateText(s("2025-03-28", "2025-04-02"), "full")).toBe("28 March – 2 April 2025");
    expect(stopDateText(s("2024-12-28", "2025-01-02"), "full")).toBe("28 December 2024 – 2 January 2025");
    expect(stopDateText(s("2024-12-28", "2025-01-02"), "month")).toBe("Dec 2024 – Jan 2025");
  });
  it("single days, bad ranges and old typed-in text", () => {
    expect(stopDateText(s("2025-03-03"), "full")).toBe("3 March 2025");
    expect(stopDateText(s("2025-03-03", "2025-03-01"), "short")).toBe("3 Mar"); // leaving before arriving: ignored
    expect(stopDateText(s("2025-03-03", "2025-03-03"), "nights")).toBe("Day trip");
    expect(stopDateText(s(undefined, undefined, " 12–18 March "), "full")).toBe("12–18 March");
  });
  it("finds the trip's first day", () => {
    expect(tripStart([s("2025-03-09"), s(), s("2025-03-01"), s("nope")])).toBe("2025-03-01");
  });
});
