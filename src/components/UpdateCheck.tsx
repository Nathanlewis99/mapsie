"use client";
import { useEffect } from "react";

/**
 * A tab left open (phones keep them for days) keeps running the version it loaded. When it comes
 * back to the foreground and a newer version is live, reload it: work in progress is saved on every
 * change, so nothing is lost. Not while someone is typing or mid-checkout.
 */
export default function UpdateCheck() {
  useEffect(() => {
    const mine = process.env.NEXT_PUBLIC_BUILD;
    if (!mine || mine === "dev") return;
    let checkedAt = 0;
    const check = async () => {
      if (document.visibilityState !== "visible" || Date.now() - checkedAt < 60_000) return;
      checkedAt = Date.now();
      try {
        const { build } = (await (await fetch("/api/version", { cache: "no-store" })).json()) as { build?: string };
        if (!build || build === mine || build === "dev") return;
        const typing = ["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName ?? "");
        if (typing || location.pathname.startsWith("/checkout")) return;
        location.reload();
      } catch {}
    };
    document.addEventListener("visibilitychange", check);
    window.addEventListener("pageshow", check); // also when Safari restores the page from its cache
    const t = setInterval(check, 15 * 60_000);
    return () => {
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("pageshow", check);
      clearInterval(t);
    };
  }, []);
  return null;
}
