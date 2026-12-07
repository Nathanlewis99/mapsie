"use client";
import { useEffect, useState } from "react";
import { track } from "@/lib/track";

/**
 * Instagram's and Facebook's built-in browsers are slow and keep their own storage. Offer to open the
 * designer in the phone's real browser: one tap on Android (straight into Chrome); on iPhones Apple
 * doesn't allow a page to leave the in-app browser reliably, so we try Safari's link and, if nothing
 * happens, show where the "Open in browser" option is. Never forced: it's a bar they can close.
 */
export function inAppBrowser(): "instagram" | "facebook" | null {
  if (typeof navigator === "undefined") return null;
  const ua = navigator.userAgent;
  if (/Instagram/i.test(ua)) return "instagram";
  if (/FBAN|FBAV|FB_IAB|FBIOS|Messenger/i.test(ua)) return "facebook";
  return null;
}

export default function OpenInBrowser({ save, inline = false, why }: { save: () => Promise<string | null>; inline?: boolean; why?: { ios: string; android: string } }) {
  const [app, setApp] = useState<ReturnType<typeof inAppBrowser>>(null);
  const [help, setHelp] = useState(false);
  const [busy, setBusy] = useState(false);
  const ios = typeof navigator !== "undefined" && /iPhone|iPad|iPod/i.test(navigator.userAgent);
  useEffect(() => {
    const a = inAppBrowser();
    try {
      if (!a || sessionStorage.getItem("mapsie-iab-closed")) return;
    } catch {}
    setApp(a);
    track("iab_prompt", { app: a ?? "", os: ios ? "ios" : "android" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  if (!app) return null;

  const close = () => {
    try {
      sessionStorage.setItem("mapsie-iab-closed", "1");
    } catch {}
    setApp(null);
  };
  const open = async () => {
    setBusy(true);
    track("iab_open", { app, os: ios ? "ios" : "android" });
    // Their map so far goes with them (browsers don't share storage).
    const id = await save().catch(() => null);
    const u = new URL(location.href);
    if (id) u.searchParams.set("d", id);
    u.searchParams.set("from", "iab");
    setBusy(false);
    if (ios) {
      location.href = `x-safari-${u.href}`; // opens Safari where iOS allows it
      setTimeout(() => setHelp(true), 1200); // still here: show the manual way
    } else {
      location.href = `intent://${u.host}${u.pathname}${u.search}#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(u.href)};end`;
    }
  };

  return (
    <div className={`${inline ? "mx-4 mt-2" : "absolute top-2 inset-x-2 z-30 mx-auto"} max-w-md rounded-2xl bg-ink text-white shadow-xl px-3 py-2 text-sm`}>
      {help ? (
        <div className="flex items-start gap-2">
          <span className="flex-1">
            Tap <b>•••</b> at the top right, then <b>{app === "instagram" ? "Open in external browser" : "Open in browser"}</b>.
          </span>
          <button onClick={close} aria-label="Close" className="px-1 text-lg leading-none text-white/60">×</button>
        </div>
      ) : (
        <div className="flex items-center gap-2">
          <span className="flex-1 leading-tight">{why ? (ios ? why.ios : why.android) : `Smoother in ${ios ? "Safari" : "Chrome"}: open the designer there?`}</span>
          <button onClick={open} disabled={busy} className="shrink-0 rounded-full bg-coral px-3 py-1.5 font-extrabold whitespace-nowrap disabled:opacity-60">
            {busy ? "Saving…" : `Open in ${ios ? "Safari" : "Chrome"}`}
          </button>
          <button onClick={close} aria-label="Close" className="px-1 text-lg leading-none text-white/60">×</button>
        </div>
      )}
    </div>
  );
}
