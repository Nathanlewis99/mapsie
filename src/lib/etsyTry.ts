"use client";
import { useSyncExternalStore } from "react";

// "Design first, buy on Etsy": an Etsy shopper designs their map here before buying,
// with no prices, checkout or links into the shop. They save it for a code, buy on
// Etsy with that code in the personalisation box, and the design is waiting on their
// order (lib/server/etsy.ts). Kept for the browser tab only.
const KEY = "mapsie-etsy-try";
const listeners = new Set<() => void>();

const read = () => {
  try {
    return sessionStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
};

export function setEtsyTry(on: boolean) {
  try {
    if (on) sessionStorage.setItem(KEY, "1");
    else sessionStorage.removeItem(KEY);
  } catch {}
  listeners.forEach((l) => l());
}

export function useEtsyTry() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    read,
    () => false,
  );
}
