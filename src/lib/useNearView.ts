"use client";
import { useEffect, useRef, useState } from "react";

// One observer for every tile: a sticker list can hold well over a thousand.
let io: IntersectionObserver | null = null;
const waiting = new Map<Element, () => void>();

function observer() {
  if (!io)
    io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          waiting.get(e.target)?.();
          waiting.delete(e.target);
          io!.unobserve(e.target);
        }
      },
      { rootMargin: "400px" },
    );
  return io;
}

/**
 * True once the element has come near the screen, and from then on. `active`: whether the element is
 * rendered (with the ref) yet; the same tile can switch between a plain image and layers.
 *
 * For art drawn from CSS layers: unlike <img loading="lazy">, a background or mask image downloads as
 * soon as it's in the page, so a list of 1,400 Hand-coloured stickers would otherwise fetch about
 * 2,800 images at once and freeze the tab.
 */
export function useNearView<T extends Element>(active = true): [React.RefObject<T | null>, boolean] {
  const ref = useRef<T>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (near || !active || !el) return;
    if (typeof IntersectionObserver === "undefined") return setNear(true);
    waiting.set(el, () => setNear(true));
    observer().observe(el);
    return () => {
      waiting.delete(el);
      io?.unobserve(el);
    };
  }, [near, active]);
  return [ref, near];
}
