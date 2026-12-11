"use client";
import type { TrackEvent } from "./funnel";

// Anonymous analytics that store nothing on the device: no cookies, no local or
// session storage. A random id lives only in this page's memory, so a "visit" is
// one page load and the client-side navigation after it (home -> editor ->
// checkout). Each step is sent once per visit. Nothing personal is collected,
// and browsers that ask not to be tracked (Global Privacy Control / Do Not Track) are skipped.

let id: string | null = null;
const sent = new Set<string>();

function optedOut() {
  const n = navigator as Navigator & { globalPrivacyControl?: boolean };
  return n.globalPrivacyControl === true || n.doNotTrack === "1";
}

export function visitId(): string | null {
  if (typeof window === "undefined" || optedOut()) return null;
  return (id ??= Math.random().toString(36).slice(2) + Date.now().toString(36));
}

export function track(name: TrackEvent, props?: Record<string, string | number | boolean>) {
  const v = visitId();
  if (!v || sent.has(name)) return;
  sent.add(name);
  const body = JSON.stringify({ v, name, props });
  if (!navigator.sendBeacon?.("/api/events", new Blob([body], { type: "application/json" })))
    fetch("/api/events", { method: "POST", body, headers: { "content-type": "application/json" }, keepalive: true }).catch(() => {});
}

/** Where this visit came from, kept in page memory only (sent with an order, to credit the right ad channel). */
export interface Attribution { source?: string; medium?: string; campaign?: string; click?: string; referrer?: string; landing?: string }
let landed: Attribution | null = null;
export const attribution = (): Attribution | undefined => (visitId() ? landed ?? undefined : undefined);

/** First event of a visit: where they came from and on what. */
export function trackVisit() {
  const p = new URLSearchParams(location.search);
  let ref = "";
  try {
    ref = document.referrer ? new URL(document.referrer).hostname.replace(/^www\./, "") : "";
  } catch {}
  if (ref === location.hostname.replace(/^www\./, "")) ref = "";
  // Which ad network sent them, from the click id it adds to the link (the id itself isn't kept).
  const click = ["gclid", "gbraid", "wbraid", "fbclid", "epik", "msclkid", "ttclid"].find((k) => p.has(k));
  landed ??= {
    ...(p.get("utm_source") ? { source: p.get("utm_source")!.slice(0, 40) } : {}),
    ...(p.get("utm_medium") ? { medium: p.get("utm_medium")!.slice(0, 40) } : {}),
    ...(p.get("utm_campaign") ? { campaign: p.get("utm_campaign")!.slice(0, 80) } : {}),
    ...(click ? { click } : {}),
    ...(ref ? { referrer: ref.slice(0, 80) } : {}),
    landing: location.pathname.slice(0, 80),
  };
  track("visit", {
    source: p.get("utm_source") ?? (ref || "direct"),
    ...(p.get("utm_campaign") ? { campaign: p.get("utm_campaign")! } : {}),
    // Which ad it was (Meta fills utm_content with the ad's name), so each ad can be judged by what its visitors did.
    ...(p.get("utm_content") ? { ad: p.get("utm_content")!.slice(0, 60) } : {}),
    landing: location.pathname.split("/").slice(0, 2).join("/") || "/",
    device: matchMedia("(pointer: coarse)").matches ? "mobile" : "desktop",
  });
}

/** A sticker search (sent after the user pauses typing). Not deduplicated: we want every term. */
export function trackSearch(q: string, results: number) {
  const v = visitId();
  const term = q.trim().toLowerCase().slice(0, 60);
  if (!v || term.length < 2) return;
  const body = JSON.stringify({ v, name: "search", props: { q: term, results } });
  if (!navigator.sendBeacon?.("/api/events", new Blob([body], { type: "application/json" })))
    fetch("/api/events", { method: "POST", body, headers: { "content-type": "application/json" }, keepalive: true }).catch(() => {});
}

/**
 * When the visitor leaves (closes the tab, switches app, navigates away): how long they stayed and
 * how far they got, so we can see where people give up. `state` is read at the moment they leave.
 * Sent once per page view; not deduplicated across views.
 */
export function trackLeave(name: "leave" | "checkout_leave", state: () => Record<string, string | number | boolean>) {
  if (typeof window === "undefined") return () => {};
  const start = Date.now();
  let sent = false;
  const send = () => {
    const v = visitId();
    if (!v || sent) return;
    sent = true;
    const body = JSON.stringify({ v, name, props: { sec: Math.round((Date.now() - start) / 1000), ...state() } });
    navigator.sendBeacon?.("/api/events", new Blob([body], { type: "application/json" }));
  };
  const onHide = () => document.visibilityState === "hidden" && send();
  window.addEventListener("pagehide", send);
  document.addEventListener("visibilitychange", onHide);
  return () => {
    window.removeEventListener("pagehide", send);
    document.removeEventListener("visibilitychange", onHide);
  };
}

/** Where the latest stops came from, so "added a stop" can be split: typed, AI, an example, a template or a partner's trip. */
export const stopSource = { v: "manual" };

/** An event we want every time (not once per visit), e.g. each place search and whether it found anything. */
export function trackEach(name: "place_search" | "ai_failed" | "map_ready" | "stripe_back" | "restored" | "exit_poll" | "style_from_ad", props: Record<string, string | number | boolean>) {
  const v = visitId();
  if (!v) return;
  const body = JSON.stringify({ v, name, props });
  if (!navigator.sendBeacon?.("/api/events", new Blob([body], { type: "application/json" })))
    fetch("/api/events", { method: "POST", body, headers: { "content-type": "application/json" }, keepalive: true }).catch(() => {});
}
