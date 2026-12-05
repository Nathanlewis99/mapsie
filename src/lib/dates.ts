import type { Stop } from "./types";

/** How stop dates are written on the map. */
export type DateFormat = "short" | "long" | "full" | "month" | "numeric" | "numeric-us" | "day" | "nights";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const DASH = "–";

type D = { y: number; m: number; d: number };

/** A real calendar date written as YYYY-MM-DD (what a date input gives). */
export function parseIso(s: string | undefined): D | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s ?? "");
  if (!m) return null;
  const [y, mo, d] = [+m[1], +m[2], +m[3]];
  const t = new Date(Date.UTC(y, mo - 1, d));
  if (t.getUTCFullYear() !== y || t.getUTCMonth() !== mo - 1 || t.getUTCDate() !== d || y < 1900 || y > 2100) return null;
  return { y, m: mo - 1, d };
}

const days = (a: D) => Date.UTC(a.y, a.m, a.d) / 86_400_000;
const pad = (n: number) => String(n).padStart(2, "0");
const mon = (m: number) => MONTHS[m].slice(0, 3);

/** The stop's leaving date, if it's valid and not before the arrival date. */
export function validTo(s: Pick<Stop, "from" | "to">): D | null {
  const a = parseIso(s.from);
  const b = parseIso(s.to);
  return a && b && days(b) >= days(a) ? b : null;
}

/** The date the trip starts: the earliest arrival date of any stop. */
export function tripStart(stops: Pick<Stop, "from">[]): string | undefined {
  return stops.map((s) => s.from).filter((x): x is string => !!parseIso(x)).sort()[0];
}

function range(a: D, b: D | null, fmt: DateFormat, start: D | null): string {
  const same = b && days(b) === days(a) ? null : b;
  switch (fmt) {
    case "numeric":
    case "numeric-us": {
      const one = (x: D) => (fmt === "numeric" ? `${pad(x.d)}/${pad(x.m + 1)}/${String(x.y).slice(2)}` : `${pad(x.m + 1)}/${pad(x.d)}/${String(x.y).slice(2)}`);
      return same ? `${one(a)} ${DASH} ${one(same)}` : one(a);
    }
    case "month":
      if (!same || (same.m === a.m && same.y === a.y)) return `${MONTHS[a.m]} ${a.y}`;
      if (same.y === a.y) return `${MONTHS[a.m]} ${DASH} ${MONTHS[same.m]} ${a.y}`;
      return `${mon(a.m)} ${a.y} ${DASH} ${mon(same.m)} ${same.y}`;
    case "day": {
      if (!start) return range(a, b, "short", null);
      const n = days(a) - days(start) + 1;
      return same ? `Day ${n}${DASH}${days(same) - days(start) + 1}` : `Day ${n}`;
    }
    case "nights": {
      if (!b) return range(a, b, "short", null);
      const n = days(b) - days(a);
      return n === 0 ? "Day trip" : `${n} night${n === 1 ? "" : "s"}`;
    }
    default: {
      const name = fmt === "short" ? mon : (m: number) => MONTHS[m];
      const year = fmt === "full";
      if (!same) return `${a.d} ${name(a.m)}${year ? ` ${a.y}` : ""}`;
      if (same.m === a.m && same.y === a.y) return `${a.d}${DASH}${same.d} ${name(a.m)}${year ? ` ${a.y}` : ""}`;
      if (same.y === a.y) return `${a.d} ${name(a.m)} ${DASH} ${same.d} ${name(same.m)}${year ? ` ${a.y}` : ""}`;
      return `${a.d} ${name(a.m)}${year || fmt === "short" || fmt === "long" ? ` ${a.y}` : ""} ${DASH} ${same.d} ${name(same.m)}${year || fmt === "short" || fmt === "long" ? ` ${same.y}` : ""}`;
    }
  }
}

/**
 * The text under a stop's name. Picked dates are written in the chosen format; older designs that
 * only have typed-in text keep showing it as typed.
 */
export function stopDateText(s: Pick<Stop, "from" | "to" | "date">, fmt: DateFormat = "short", start?: string): string {
  const a = parseIso(s.from);
  if (!a) return s.date?.trim() ?? "";
  return range(a, validTo(s), fmt, parseIso(start));
}

export const DATE_FORMATS: { id: DateFormat; label: string }[] = [
  { id: "short", label: "3–9 Mar" },
  { id: "long", label: "3–9 March" },
  { id: "full", label: "3–9 March 2025" },
  { id: "month", label: "March 2025" },
  { id: "numeric", label: "03/03/25" },
  { id: "numeric-us", label: "03/03/25 (US, month first)" },
  { id: "day", label: "Day 1–6" },
  { id: "nights", label: "6 nights" },
];
