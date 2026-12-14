// This week's promotions (shared by browser and server).
//  - Black Friday: 10% off everything with BLACKFRIDAY10, shown in the banner, until the end of Monday 30 Nov (UK).
//  - Save your map: after someone shows intent in the designer we offer to email them their map, with a
//    personal code for SAVE_OFFER_PCT% off that expires an hour later (a trial for this week).
export const BLACK_FRIDAY = { code: "BLACKFRIDAY10", pct: 10, ends: "2026-12-01T00:00:00Z" } as const;
export const SAVE_OFFER = { pct: 15, minutes: 60, ends: "2026-12-01T00:00:00Z" } as const;

/**
 * Christmas unlock: visitors from our Facebook and Instagram ads get 10% off once they add their first
 * place, until the Christmas print cut-off. XMAS10 is a Stripe code (coupon mapsie-xmas10) that expires then.
 */
export const XMAS_UNLOCK = { code: "XMAS10", pct: 10, ends: "2026-12-17T00:00:00Z", until: "Wed 16 Dec" } as const;
export const xmasUnlockOn = (now = Date.now()) => now < Date.parse(XMAS_UNLOCK.ends);
const META_SOURCES = new Set(["fb", "ig", "msg", "an", "th", "facebook", "instagram", "m.facebook.com", "l.facebook.com", "lm.facebook.com"]);
const FROM_META = "mapsie-from-meta";
/** Arrived from Facebook or Instagram (an ad's utm_source, or Meta's click id), now or earlier in this browser. */
export function fromMeta(search: string): boolean {
  const p = new URLSearchParams(search);
  const now = META_SOURCES.has((p.get("utm_source") ?? "").toLowerCase()) || p.has("fbclid");
  try {
    if (now) localStorage.setItem(FROM_META, "1");
    return now || localStorage.getItem(FROM_META) === "1";
  } catch {
    return now;
  }
}

export const blackFridayOn = (now = Date.now()) => now < Date.parse(BLACK_FRIDAY.ends);
export const saveOfferOn = (now = Date.now()) => now < Date.parse(SAVE_OFFER.ends);

/** A personal code the visitor got from "Save your map", kept in their browser until it expires. */
export interface MyOffer { code: string; pct: number; expiresAt: string }
const KEY = "mapsie-offer";
export function myOffer(): MyOffer | null {
  try {
    const o = JSON.parse(localStorage.getItem(KEY) ?? "null") as MyOffer | null;
    return o && Date.parse(o.expiresAt) > Date.now() ? o : null;
  } catch {
    return null;
  }
}
export function rememberOffer(o: MyOffer) {
  try {
    localStorage.setItem(KEY, JSON.stringify(o));
  } catch {}
}
export const minutesLeft = (o: MyOffer, now = Date.now()) => Math.max(0, Math.ceil((Date.parse(o.expiresAt) - now) / 60_000));
export const countdown = (o: MyOffer, now = Date.now()) => {
  const s = Math.max(0, Math.floor((Date.parse(o.expiresAt) - now) / 1000));
  if (s >= 86400) return `${Math.floor(s / 86400)}d ${Math.floor((s % 86400) / 3600)}h`;
  if (s >= 3600) return `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`;
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};
