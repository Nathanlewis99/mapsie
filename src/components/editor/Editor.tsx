"use client";
import { MODES } from "@/lib/geo";
import { crowdedStickers, crowding, tidyDesign } from "@/lib/legibility";
import { personaliseTrip, type PublicPartner } from "@/lib/partners";
import { TEMPLATES } from "@/lib/templates";
import { applyPreset } from "@/lib/lookMatch";
import { keepAdStyle } from "@/lib/adStyle";
import { PRESETS } from "@/lib/themes";
import EmailDesign from "./EmailDesign";
import SaveOffer from "./SaveOffer";
import ExitPoll from "./ExitPoll";
import StickerEditor from "./StickerEditor";
import { countdown, fromMeta, myOffer, rememberOffer, XMAS_UNLOCK, xmasUnlockOn, type MyOffer } from "@/lib/offers";
import { adEvent } from "@/lib/adTrack";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { nanoid } from "nanoid";
import Logo from "@/components/Logo";
import { setEtsyTry, useEtsyTry } from "@/lib/etsyTry";
import Icon from "@/components/Icon";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import FramedPoster, { frameWidth } from "@/components/FramedPoster";
import WallPreview from "@/components/WallPreview";
import FullScreenPreview from "@/components/editor/FullScreenPreview";
import { newDesign, useEditor } from "@/lib/store";
import { reverseGeocode } from "@/lib/geo";
import { FRAMES, itemPrice, MOUNTS, money, designAspect, PRODUCTS, REGIONS } from "@/lib/products";
import { FONTS, fontBold, fontCss } from "@/lib/fonts";
import { ART_STYLES, stickerSrc, type ArtStyleId } from "@/lib/stickers";
import { PALETTE_NAMES, STYLE_LABELS, getOriginal, stylesFor, type OriginalStyle } from "@/lib/originals";
import { PHOTO_BORDERS, PHOTO_BORDER_COLOURS, PHOTO_FILTERS, PHOTO_SHAPES, photoLook, type PhotoBorder, type PhotoFilter, type PhotoShape } from "@/lib/photoStyle";
import { normalizeDesign, type Design, type TextEffect } from "@/lib/types";
import { TripPanel, StylePanel, StickersPanel, TextPanel, SizePanel } from "./Panels";
import { stopSource, track, trackEach, trackLeave } from "@/lib/track";
import { isInlinePhoto, photosInFlight, sendInlinePhoto } from "@/lib/photos";
import { EXAMPLES, adExample, exampleOf } from "@/lib/adExamples";

const TABS = [
  { id: "trip", label: "Trip", icon: "🧭" },
  { id: "style", label: "Style", icon: "🎨" },
  { id: "stickers", label: "Stickers", icon: "🐊" },
  { id: "text", label: "Text", icon: "✍️" },
  { id: "size", label: "Size", icon: "🖼️" },
] as const;
type Tab = (typeof TABS)[number]["id"];
/** The guided path on phones: trip, then style, then size, then order. */
const NEXT: Partial<Record<Tab, Tab>> = { trip: "style", style: "size", stickers: "size", text: "size" };
type Sheet = "peek" | "half" | "full";
/** Map stage height on phones for each panel size (the panel takes the rest). */
const STAGE_H: Record<Sheet, string> = { peek: "h-[66dvh]", half: "h-[54dvh]", full: "h-[26dvh]" };

/** Text sticker effects, with the CSS used for the little previews in the picker. */
const EFFECTS: { id: TextEffect; label: string; preview: React.CSSProperties }[] = [
  { id: "none", label: "None", preview: {} },
  { id: "glow", label: "Glow", preview: { textShadow: "0 0 3px rgba(255,255,255,.9), 0 0 8px rgba(255,255,255,.7)" } },
  { id: "outline", label: "Outline", preview: { WebkitTextStroke: "3px #fff", paintOrder: "stroke fill" } },
  { id: "shadow", label: "Shadow", preview: { textShadow: "1.5px 2px 2px rgba(0,0,0,.45)" } },
  { id: "neon", label: "Neon", preview: { textShadow: "0 0 3px #ff6b4a, 0 0 9px rgba(255,107,74,.7), 0 0 16px rgba(255,107,74,.5)" } },
  { id: "label", label: "Label", preview: { background: "#fff", padding: "0 8px", borderRadius: 8 } },
];

async function saveSnapshot(design: Design): Promise<string> {
  const r = await fetch("/api/designs", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(design) });
  if (!r.ok) throw new Error("save failed");
  return (await r.json()).id;
}

/**
 * Opening a link that starts a new map (an example, a partner's trip, a shared design…) shouldn't lose
 * the one they were working on: keep it, so they can switch back.
 */
const PREV = "mapsie-previous";
let keptAt = 0;
function keepPrevious() {
  const d = useEditor.getState().design;
  // Once per link: the link handler can run twice, and the second time the new map is already in.
  // (An ad's example that they never changed isn't theirs to keep.)
  if (!d.stops.length || exampleOf(d) || Date.now() - keptAt < 5000) return;
  keptAt = Date.now();
  try {
    localStorage.setItem(PREV, JSON.stringify(d));
  } catch {
    try {
      // Too big with photos: keep it without them rather than not at all.
      localStorage.setItem(PREV, JSON.stringify({ ...d, photos: [] }));
    } catch {}
  }
  // Tell the editor (once the new map is in) so it can offer the old one back.
  setTimeout(() => window.dispatchEvent(new CustomEvent("mapsie-previous")), 800);
}
function previousDesign(): Design | null {
  try {
    const d = JSON.parse(localStorage.getItem(PREV) ?? "null") as Design | null;
    return d?.stops?.length ? d : null;
  } catch {
    return null;
  }
}

export default function Editor() {
  const store = useEditor();
  const { design, selectedSticker, selectedLabel, fitRequest, region, past, future, savedId, dirty, roadsLoading } = store;
  const labelStop = design.stops.find((s) => s.id === selectedLabel);
  // Still an ad's example map (see adExamples)? Then it isn't theirs yet.
  const exId = exampleOf(design);
  const ex = exId ? EXAMPLES[exId] : null;
  const [me, setMe] = useState<{ user: { email: string; name: string | null; picture: string | null } | null; googleEnabled: boolean } | null>(null);
  const [tab, setTab] = useState<Tab>("trip");
  // On phones the editing panel is a sheet: drag or tap its handle for more (or less) room.
  const [sheet, setSheet] = useState<Sheet>("half");
  const sheetDrag = useRef<{ y: number } | null>(null);
  const [pickMode, setPickMode] = useState(false);
  const [busy, setBusy] = useState<"" | "order" | "share" | "save" | "partner">("");
  const [toast, setToast] = useState("");
  const [wall, setWall] = useState(false);
  const [emailOpen, setEmailOpen] = useState(false);
  const [emailNudge, setEmailNudge] = useState(false);
  // Phones: after adding a sticker, lower the panel so they can see it and drag it into place.
  const stickerCount = useRef<number | null>(null);
  const [placing, setPlacing] = useState(false);
  // Until the map has drawn (several seconds on a slow phone), an empty design shows a finished print.
  const [mapDrawn, setMapDrawn] = useState(false);
  const [waitPrint, setWaitPrint] = useState("/examples/route-66-600.webp");
  useEffect(() => {
    if (/vintage-heritage|style=heritage/.test(location.search)) setWaitPrint("/examples/heritage-edinburgh-600.webp");
    else if (/describe-your-trip|example=southeast-asia/.test(location.search)) setWaitPrint("/examples/southeast-asia-600.webp");
  }, []);
  // The "Where did you go?" card on an empty map, until they pick one of its options.
  const [startHidden, setStartHidden] = useState(false);
  const [fontMenu, setFontMenu] = useState(false);
  const [fxMenu, setFxMenu] = useState(false);
  useEffect(() => {
    setFontMenu(false);
    setFxMenu(false);
  }, [selectedSticker]);
  // "Lock framing": the map stays put and the poster itself can be zoomed and panned,
  // so labels and stickers are easy to rearrange on a phone.
  const [locked, setLocked] = useState(false);
  // The editor has started: remove the instant shell (app/create/EditorShell).
  useEffect(() => {
    document.documentElement.dataset.editorReady = "1";
  }, []);
  // On touch screens, framing starts locked: scrolling and pinching shouldn't move the map by accident.
  useEffect(() => {
    if (window.matchMedia("(pointer: coarse)").matches) setLocked(true);
  }, []);
  const [zoom, setZoom] = useState({ k: 1, x: 0, y: 0 });
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  const lockedRef = useRef(locked);
  lockedRef.current = locked;
  const router = useRouter();
  const params = useSearchParams();

  // Etsy buyers design here what they've already paid for on Etsy: the size and frame
  // are fixed by their order, and "Order print" becomes "Send to print".
  type EtsyCtx = { id: string; k: string; productId: string; frame: string; paper: Design["paper"]; mount: Design["mount"]; format: "print" | "digital"; label: string; receiptId: string; unit: number; of: number };
  const [etsy, setEtsy] = useState<EtsyCtx | null>(null);
  useEffect(() => {
    const id = params.get("etsy");
    const k = params.get("k");
    let stored: EtsyCtx | null = null;
    try {
      stored = JSON.parse(sessionStorage.getItem("mapsie-etsy") ?? "null");
    } catch {}
    const want = id && k ? { id, k } : stored;
    if (!want) return;
    fetch(`/api/etsy/orders/${want.id}?k=${encodeURIComponent(want.k)}`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((o: Omit<EtsyCtx, "k"> & { status: string }) => {
        if (o.status !== "awaiting_design") throw new Error("done");
        const ctx = { ...o, k: want.k };
        setEtsy(ctx);
        try {
          sessionStorage.setItem("mapsie-etsy", JSON.stringify(ctx));
        } catch {}
      })
      .catch(() => {
        setEtsy(null);
        try {
          sessionStorage.removeItem("mapsie-etsy");
        } catch {}
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params]);
  // Design first, buy on Etsy (lib/etsyTry.ts): an Etsy shopper trying it out before buying.
  // No prices, offers, checkout or links into the shop; "Order" becomes "Save my design".
  const etsyTry = useEtsyTry() && !etsy;
  useEffect(() => {
    if (params.get("etsytry") === null) return;
    setEtsyTry(true);
    track("etsy_try_start");
    if (params.get("d") === null) router.replace("/create");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params]);
  useEffect(() => {
    if (etsy) setEtsyTry(false); // a real Etsy order takes over
  }, [etsy]);
  const leaveEtsy = () => {
    setEtsy(null);
    try {
      sessionStorage.removeItem("mapsie-etsy");
    } catch {}
  };
  const stage = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });

  useLayoutEffect(() => {
    const el = stage.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setBox({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    fetch("/api/auth/me").then((r) => r.json()).then(setMe).catch(() => setMe({ user: null, googleEnabled: false }));
  }, []);

  /** Save the current map as a new map in the account, and keep editing that copy. */
  const saveCopy = async () => {
    setBusy("save");
    try {
      const st = useEditor.getState();
      const r = await fetch("/api/me/designs", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ design: { ...st.design, id: nanoid(10) }, name: `${st.design.title || "Untitled map"} (copy)` }),
      });
      if (!r.ok) throw new Error();
      st.setSaved((await r.json()).id);
      track("saved_design");
      setToast("Saved as a copy ✓ You're now editing the copy; the original is unchanged.");
    } catch {
      setToast("Couldn't save a copy, please try again.");
    }
    setBusy("");
  };

  // A partner signed in on this browser can save maps to their partner account.
  const [partnerMe, setPartnerMe] = useState<{ id: string; name: string } | null>(null);
  useEffect(() => {
    fetch("/api/partner/me")
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => setPartnerMe(j?.partner ?? null))
      .catch(() => {});
  }, []);
  const saveToPartner = async () => {
    if (!partnerMe) return;
    setBusy("partner");
    try {
      const r = await fetch("/api/partner/designs", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ design: useEditor.getState().design, partnerId: partnerMe.id }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error);
      setToast(`Saved to ${partnerMe.name} ✓ Order prints or sell it from your partner dashboard.`);
    } catch (e) {
      setToast((e as Error).message || "Couldn't save, please try again.");
    }
    setBusy("");
  };

  /** From the start card on an empty map: open the Trip panel and focus the right box, or load an example. */
  const startWith = (how: "describe" | "search" | "example") => {
    track("start_card", { how });
    setStartHidden(true); // they've chosen: get the card out of the way of the box they're about to use
    setTab("trip");
    if (how === "example") {
      const pick = TEMPLATES[Math.floor(Math.random() * TEMPLATES.length)];
      stopSource.v = "example";
      useEditor.getState().applyTemplate(pick);
      keepAdStyle();
      setToast("Here's an example: swap in your own stops, style and photos.");
      return;
    }
    // On a phone, open the panel far enough that the box and the keyboard both fit.
    if (sheet === "peek") setSheet("half");
    setTimeout(() => {
      const el = ((how === "describe" && document.getElementById("describe-trip")) || document.getElementById("stop-search")) as HTMLElement | null;
      el?.scrollIntoView({ behavior: "smooth", block: "center" });
      el?.focus();
    }, 150);
  };

  /** Save to the signed-in user's account (sends them to sign in first if needed). */
  const save = async () => {
    if (!me?.user) {
      window.location.href = `/signin?next=${encodeURIComponent("/create?save=1")}`;
      return;
    }
    setBusy("save");
    try {
      const st = useEditor.getState();
      const r = await fetch("/api/me/designs", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ design: st.design, id: st.savedId ?? undefined }),
      });
      if (!r.ok) throw new Error();
      st.setSaved((await r.json()).id);
      track("saved_design");
      setToast("Saved to your account ✓");
    } catch {
      setToast("Couldn't save, please try again.");
    }
    setBusy("");
  };

  // /create?saved=<id> opens a design from the account, ?new=1 starts fresh,
  // ?save=1 finishes a save that was interrupted by signing in.
  useEffect(() => {
    if (!me) return;
    const saved = params.get("saved");
    if (saved) {
      fetch(`/api/me/designs/${saved}`)
        .then((r) => (r.ok ? r.json() : Promise.reject()))
        .then((s: { id: string; design: Design }) => {
          useEditor.getState().loadSaved(s.id, s.design);
          if (params.get("copied")) setToast("This is your copy: change anything you like. The original is safe in My account.");
          router.replace("/create");
        })
        .catch(() => setToast("Sorry, we couldn't open that map."));
    } else if (params.get("product") || params.get("format")) {
      // From a shopping ad / product feed: preselect the size, frame and mount it showed.
      const pick = <T extends { id: string }>(list: readonly T[], v: string | null) => (list.some((x) => x.id === v) ? (v as T["id"]) : undefined);
      const patch = {
        ...(pick(PRODUCTS, params.get("product")) ? { productId: params.get("product")! } : {}),
        ...(pick(FRAMES, params.get("frame")) ? { frame: params.get("frame") as Design["frame"] } : {}),
        ...(pick(MOUNTS, params.get("mount")) ? { mount: params.get("mount") as Design["mount"] } : {}),
        ...(params.get("format") === "digital" ? { format: "digital" as const } : {}),
      };
      if (Object.keys(patch).length) useEditor.getState().set(patch as Partial<Design>);
      const r = params.get("region");
      if (r && REGIONS.some((x) => x.id === r)) useEditor.getState().setRegion(r as typeof region);
      router.replace("/create");
    } else if (params.get("partner")) {
      // From a partner's page (mapsie.shop/with/<partner>): their route, credited to them if ordered.
      const pid = params.get("partner")!;
      const tripId = params.get("trip");
      fetch(`/api/partners/${encodeURIComponent(pid)}`)
        .then((r) => (r.ok ? r.json() : Promise.reject()))
        .then((p: PublicPartner) => {
          const t = p.trips.find((x) => x.id === tripId);
          keepPrevious();
          stopSource.v = "partner";
          const ed = useEditor.getState();
          if (!t) ed.reset();
          // Credit the partner first (not an undoable edit, so undo can't lose it), then draw their route.
          useEditor.setState((st) => ({ design: { ...st.design, partnerRef: p.id } }));
          if (t) useEditor.getState().applyTemplate(personaliseTrip(t, params.get("n") ?? undefined, params.get("x") ?? undefined));
          if (p.region && REGIONS.some((x) => x.id === p.region)) useEditor.getState().setRegion(p.region);
          setToast(p.promoCode ? `Welcome from ${p.name}! Use code ${p.promoCode} at checkout for ${p.discountPct}% off.` : `Welcome from ${p.name}! Make it your own.`);
        })
        .catch(() => useEditor.getState().reset())
        .finally(() => router.replace("/create"));
    } else if (params.get("template")) {
      // From an occasion page: start from that quick-start trip.
      const t = TEMPLATES.find((x) => x.id === params.get("template"));
      if (t) keepPrevious(), (stopSource.v = "template"), useEditor.getState().applyTemplate(t);
      router.replace("/create");
    } else if (params.get("describe") !== null) {
      // From an occasion page: a fresh map, with "Describe your trip" filled in (the box reads it once).
      try {
        sessionStorage.setItem("mapsie-describe", (params.get("describe") ?? "").slice(0, 2000));
      } catch {}
      keepPrevious();
      useEditor.getState().reset();
      router.replace("/create");
    } else if (params.get("new")) {
      keepPrevious();
      useEditor.getState().reset();
      router.replace("/create");
    } else if (params.get("save") && me.user) {
      router.replace("/create");
      save();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params, me]);

  // Open a shared design: /create?d=<id>
  useEffect(() => {
    const id = params.get("d");
    if (!id) return;
    fetch(`/api/designs/${id}`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d: Design) => {
        keepPrevious();
        stopSource.v = "shared";
        useEditor.getState().load(normalizeDesign(d));
        setToast("Design loaded. Make it your own!");
        router.replace("/create");
      })
      .catch(() => setToast("Sorry, we couldn't find that design."));
  }, [params, router]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(""), 3500);
    return () => clearTimeout(t);
  }, [toast]);

  // Keyboard: undo/redo, delete sticker, escape
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = ["INPUT", "TEXTAREA"].includes((e.target as HTMLElement).tagName);
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === "z" && !typing) {
        e.preventDefault();
        if (e.shiftKey) store.redo();
        else store.undo();
        return;
      }
      if (mod && e.key.toLowerCase() === "y" && !typing) return e.preventDefault(), store.redo();
      if (typing) return;
      if (selectedSticker && (e.key === "Delete" || e.key === "Backspace")) store.removeSticker(selectedSticker);
      if (e.key === "Escape") {
        store.select(null);
        store.selectLabel(null);
        setPickMode(false);
        setWall(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selectedSticker, store]);

  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const clampK = (k: number) => Math.min(5, Math.max(1, k));
    // Zoom about a point (client coords) so what's under the finger/cursor stays put.
    const zoomAt = (k2: number, cx: number, cy: number) => {
      const r = el.getBoundingClientRect();
      const { k, x, y } = zoomRef.current;
      const nk = clampK(k2);
      const px = cx - r.left - r.width / 2, py = cy - r.top - r.height / 2;
      const nx = nk === 1 ? 0 : px - ((px - x) * nk) / k;
      const ny = nk === 1 ? 0 : py - ((py - y) * nk) / k;
      setZoom({ k: nk, x: nx, y: ny });
    };
    const onWheel = (e: WheelEvent) => {
      if (!lockedRef.current) return;
      e.preventDefault();
      e.stopPropagation();
      zoomAt(zoomRef.current.k * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0025)), e.clientX, e.clientY);
    };
    const pts = new Map<number, { x: number; y: number }>();
    let pinch: { d: number; k: number; mx: number; my: number; x: number; y: number } | null = null;
    let pan: { sx: number; sy: number; k: number; x: number; y: number } | null = null;
    const onDown = (e: PointerEvent) => {
      if (!lockedRef.current) return;
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pts.size === 2) {
        const [a, b] = [...pts.values()];
        const { k, x, y } = zoomRef.current;
        pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, k, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2, x, y };
        pan = null;
        e.stopPropagation();
      } else if (pts.size === 1) {
        // One finger on empty map (not a pin, label or sticker) pans the zoomed poster.
        const t = e.target as HTMLElement;
        if (t.closest(".maplibregl-canvas") || t === el) pan = { sx: e.clientX, sy: e.clientY, ...zoomRef.current };
      }
    };
    const onMove = (e: PointerEvent) => {
      if (!pts.has(e.pointerId)) return;
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinch && pts.size >= 2) {
        const [a, b] = [...pts.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
        const r = el.getBoundingClientRect();
        const nk = clampK((pinch.k * d) / pinch.d);
        const px = pinch.mx - r.left - r.width / 2, py = pinch.my - r.top - r.height / 2;
        setZoom({ k: nk, x: px - ((px - pinch.x) * nk) / pinch.k + (mx - pinch.mx), y: py - ((py - pinch.y) * nk) / pinch.k + (my - pinch.my) });
      } else if (pan && zoomRef.current.k > 1) {
        setZoom({ k: pan.k, x: pan.x + e.clientX - pan.sx, y: pan.y + e.clientY - pan.sy });
      }
    };
    const onUp = (e: PointerEvent) => {
      pts.delete(e.pointerId);
      if (pts.size < 2) pinch = null;
      if (pts.size === 0) pan = null;
    };
    el.addEventListener("wheel", onWheel, { passive: false, capture: true });
    el.addEventListener("pointerdown", onDown, true);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    return () => {
      el.removeEventListener("wheel", onWheel, true);
      el.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
  }, []);
  useEffect(() => {
    if (!locked) setZoom({ k: 1, x: 0, y: 0 });
  }, [locked]);

  useEffect(() => {
    const n = design.stickers.length;
    const was = stickerCount.current;
    stickerCount.current = n;
    if (was === null || n <= was || tab !== "stickers") return;
    if (!window.matchMedia("(max-width: 1023px)").matches) return;
    setSheet("peek");
    setPlacing(true);
    setToast("Sticker added! Drag it into place, and use the bar at the top to resize or restyle it.");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [design.stickers.length]);
  useEffect(() => {
    if (tab !== "stickers") setPlacing(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

  // Funnel analytics (anonymous): opened the editor, added a stop, made it their own.
  const firstLook = useRef<{ key: string; map: string } | null>(null);
  const stopCount = useRef<number | null>(null);
  const wasExample = useRef<string | null>(null);
  useEffect(() => {
    track("editor_open");
    adEvent({ name: "view_design" });
  }, []);
  useEffect(() => {
    const was = wasExample.current;
    wasExample.current = exId;
    const n = design.stops.length;
    const grew = stopCount.current !== null && n > stopCount.current;
    // The example became their own map: their place or trip took its stops' place, or they changed its trip.
    const own = !!was && !exId && n > 0;
    const swapped = own && design.stops.every((x) => !/^s\d+$/.test(x.id));
    if ((grew && !exId) || swapped) track("stop_added", { source: stopSource.v });
    if (own) track("example_own", { id: was!, how: swapped ? stopSource.v : "edited", stops: n });
    // On a phone, put the keyboard away: this is the moment to see their own map.
    if (swapped && window.innerWidth < 768) (document.activeElement as HTMLElement | null)?.blur?.();
    if (exId && !was) track("example_shown", { id: exId });
    stopSource.v = "manual";
    stopCount.current = n;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [design.stops.length, exId]);
  const lookKey = JSON.stringify([design.theme, design.text, design.title, design.subtitle, design.stickers.length, design.markers, design.font]);
  useEffect(() => {
    // An example arriving, or its trip being swapped for theirs, changes the look without them choosing to.
    const map = exId ?? "own";
    const from = firstLook.current;
    if (from && from.map === map && from.key !== lookKey) track("customised");
    firstLook.current = { key: lookKey, map };
  }, [lookKey, exId]);
  useEffect(() => {
    if (wall) track("wall_preview");
  }, [wall]);
  useEffect(() => {
    if (locked) track("lock_framing");
  }, [locked]);

  const aspect = designAspect(design);
  const pad = box.w < 640 ? 24 : 56;
  const fitW = Math.min(box.w - pad, (box.h - pad) / aspect);
  const posterW = Math.floor(Math.max(180, fitW - frameWidth(design, fitW) * 2));
  const sel = design.stickers.find((s) => s.id === selectedSticker);
  // Phones get a short sticker bar with "Edit", which opens the full-screen sticker editor.
  const [phone, setPhone] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 1023px)");
    const on = () => setPhone(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  const [editingSticker, setEditingSticker] = useState(false);
  useEffect(() => {
    if (!sel) setEditingSticker(false);
  }, [sel]);
  const price = itemPrice(design, region);

  useEffect(() => {
    if (!etsy) return;
    const locked = { productId: etsy.productId, frame: etsy.frame as Design["frame"], paper: etsy.paper ?? "ema", mount: etsy.mount ?? "none", format: etsy.format ?? "print" };
    if ((Object.keys(locked) as (keyof typeof locked)[]).some((k) => (design[k] ?? (k === "format" ? "print" : undefined)) !== locked[k])) {
      const changed = design.productId !== etsy.productId && design.stops.length > 0;
      store.set(locked);
      if (changed) setToast(`Your size and frame come from your Etsy order (${etsy.label}).`);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [etsy, design.productId, design.frame, design.paper, design.mount, design.format]);

  // Etsy buyers who want a different print: save the map so it carries over, then
  // choose the new print (bought on Etsy, with the first order refunded).
  const switchPrint = async () => {
    if (!etsy) return;
    setBusy("order");
    try {
      const id = await saveSnapshot(design);
      router.push(`/etsy/${etsy.id}/change?k=${encodeURIComponent(etsy.k)}&d=${id}`);
    } catch {
      setToast("Couldn't save your design, please try again.");
      setBusy("");
    }
  };

  // Overlapping stops, names, stickers or photos: offer to tidy them from the map itself.
  const crowdCount = useMemo(() => {
    if (!design.stops.length && !design.stickers.length) return 0;
    return new Set(crowding(design).flat()).size + crowdedStickers(design).length;
  }, [design]);

  // After Uncrowd, whatever it couldn't fix shouldn't keep the button up: show it again only if
  // something new starts overlapping.
  const [crowdAccepted, setCrowdAccepted] = useState(0);
  useEffect(() => {
    if (crowdCount === 0) setCrowdAccepted(0);
  }, [crowdCount]);

  // A tapped transport icon: the stop its leg leads to.
  const [selectedLeg, setSelectedLeg] = useState<string | null>(null);
  const legStop = design.stops.find((s) => s.id === selectedLeg);
  const legIndex = design.stops.findIndex((s) => s.id === selectedLeg);

  // Stops outside the printed map area (e.g. after zooming in to tidy a detail).
  const [offFrame, setOffFrame] = useState<string[]>([]);
  // The trip only fills a small part of the map: fitting would zoom in to it.
  const [loose, setLoose] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [offWarn, setOffWarn] = useState(false);
  const fitTrip = () => {
    setLocked(false);
    setZoom({ k: 1, x: 0, y: 0 });
    store.requestFit();
    setOffWarn(false);
    // Touch screens: lock again once the map has moved to fit.
    if (window.matchMedia("(pointer: coarse)").matches) setTimeout(() => setLocked(true), 1200);
  };

  // Ordering the ad's example itself: check that's what they mean.
  const [exWarn, setExWarn] = useState(false);
  const order = async (force?: boolean) => {
    // Still the ad's example? Offer to put their own place on it before they buy someone else's map.
    if (force !== true && exId && !partnerMe) {
      track("example_order", { id: exId });
      setExWarn(true);
      return;
    }
    setExWarn(false);
    // Don't let anyone order a print with part of their trip cut off without knowing.
    if (force !== true && offFrame.length && design.stops.length) {
      setOffWarn(true);
      return;
    }
    setOffWarn(false);
    track("order_click");
    setBusy("order");
    if (etsyTry) {
      // Nothing to buy here: keep the design under a code for their Etsy order.
      try {
        const id = await saveSnapshot(design);
        const r = await fetch("/api/etsy/try", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ designId: id }) });
        const j = await r.json().catch(() => ({}));
        if (!r.ok || !j.code) throw new Error(j.error);
        track("etsy_try_save");
        router.push(`/etsy/try/${j.code}`);
      } catch {
        setToast("Couldn't save your design, please try again.");
        setBusy("");
      }
      return;
    }
    try {
      const id = await saveSnapshot(design);
      router.push(etsy ? `/etsy/${etsy.id}/confirm?k=${encodeURIComponent(etsy.k)}&d=${id}` : `/checkout/${id}`);
    } catch {
      setToast("Couldn't save your design, please try again.");
      setBusy("");
    }
  };

  // Photos held as data in the design (just added, or an older map) go up to our side once and the
  // design keeps a link instead, so it stays small and quick to edit and save on phones (lib/photos.ts).
  const inlinePhotos = design.stickers.filter((st) => st.kind === "photo" && isInlinePhoto(st.src)).map((st) => st.src);
  const inlineKey = inlinePhotos.map((src) => src.length + src.slice(-24)).join("|");
  useEffect(() => {
    for (const src of inlinePhotos) sendInlinePhoto(src).then((url) => url && useEditor.getState().swapPhotoSrc(src, url));
  }, [inlineKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // Keep a copy of the map on our side (under a cookie, no sign-up) as they work, so it's there when
  // they come back even if the browser has cleared its storage. Not for Etsy or partner sessions.
  // Keyed on the design object itself (every change makes a new one), written out only when it's sent.
  const draftOn = !etsy && !partnerMe && design.stops.length > 0 && !exId; // an untouched example isn't their map
  useEffect(() => {
    if (!draftOn) return;
    const t = setTimeout(() => {
      if (photosInFlight()) return; // saved again once the photo's link is in (that's a change too)
      const body = JSON.stringify(useEditor.getState().design);
      if (body.length > 4_000_000) return;
      fetch("/api/drafts", { method: "POST", headers: { "content-type": "application/json" }, body, keepalive: body.length < 60_000 }).catch(() => {});
    }, 4000);
    return () => clearTimeout(t);
  }, [design, draftOn]);
  // The ad's own finished map (see adExamples), shown until they put their own place or trip on it.
  const [cardHidden, setCardHidden] = useState(false);
  const loadExample = async (id: string) => {
    try {
      const r = await fetch(`/examples/designs/${id}.json`);
      if (!r.ok) throw new Error();
      const d = (await r.json()) as Design;
      const cur = useEditor.getState().design;
      if (cur.stops.length && !exampleOf(cur)) return; // they started something meanwhile
      // The example in the default size and unframed, so the price they see is the usual "from" price.
      const fresh = newDesign();
      useEditor.getState().load(normalizeDesign({ ...d, productId: fresh.productId, frame: fresh.frame, mount: fresh.mount, format: fresh.format }));
      setStartHidden(true);
      setCardHidden(false);
    } catch {}
  };
  /**
   * From the example's card: straight to the box for their own place or trip. The example stays on
   * screen until that arrives (their place then takes its stops' place), so they never face a blank map.
   */
  const makeItYours = (how: "describe" | "search" | "keep") => {
    track("example_action", { how, id: exId ?? "" });
    setCardHidden(true);
    setExWarn(false);
    if (how === "keep") return;
    setTab("trip");
    if (sheet === "peek") setSheet("half"); // on a phone: room for the box and the keyboard
    const box = () => document.getElementById(how === "describe" ? "describe-trip" : "stop-search") as HTMLElement | null;
    box()?.focus({ preventScroll: true }); // now, within their tap: phones only bring the keyboard up then
    if (how === "describe") window.dispatchEvent(new CustomEvent("mapsie-describe")); // the Trip panel opens the box
    setTimeout(() => {
      const el = box() ?? document.getElementById("stop-search");
      el?.scrollIntoView({ behavior: "smooth", block: "center" });
      if (document.activeElement !== el) el?.focus();
    }, 150);
  };
  // Back with an empty map (and no link telling us what to open)? Bring back their map.
  const [prev, setPrev] = useState<Design | null>(null);
  useEffect(() => {
    // (Not "etsytry": an Etsy shopper coming back gets their map back too, from the cookie copy.)
    const keys = ["saved", "product", "format", "partner", "template", "describe", "new", "d", "etsy"];
    if (keys.some((k) => params.get(k) !== null)) return;
    const asked = adExample(new URLSearchParams(params.toString()));
    const here = useEditor.getState().design;
    const hereEx = exampleOf(here);
    if (here.stops.length && !hereEx) return; // their own map is here already
    if (hereEx) {
      // An example from an earlier visit that they never changed: show the one this ad was about.
      if (asked && asked !== hereEx) loadExample(asked);
      return;
    }
    fetch("/api/drafts")
      .then((r) => r.json())
      .catch(() => ({ design: null }))
      .then((j: { design: Design | null }) => {
        // (For a few days untouched examples were kept as drafts: those aren't their map either.)
        const draftEx = exampleOf(j.design);
        if (!j.design || draftEx) {
          const id = asked ?? draftEx;
          return id ? loadExample(id) : undefined;
        }
        if (useEditor.getState().design.stops.length) return;
        stopSource.v = "restored";
        useEditor.getState().load(normalizeDesign(j.design));
        trackEach("restored", { from: "server", stops: j.design.stops.length });
        setToast("Welcome back! Here's the map you were making.");
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // The map they had before a link replaced it, offered back for a while.
  useEffect(() => {
    const check = () => {
      const p = previousDesign();
      const cur = useEditor.getState().design;
      if (p && JSON.stringify(p.stops.map((s) => s.name)) !== JSON.stringify(cur.stops.map((s) => s.name))) setPrev(p);
    };
    window.addEventListener("mapsie-previous", check);
    return () => window.removeEventListener("mapsie-previous", check);
  }, []);
  const restorePrevious = () => {
    if (!prev) return;
    const other = useEditor.getState().design;
    useEditor.getState().load(normalizeDesign(prev));
    try {
      localStorage.setItem(PREV, JSON.stringify(other)); // so the other one isn't lost either
    } catch {}
    trackEach("restored", { from: "previous", stops: prev.stops.length });
    setPrev(null);
    setToast("Here's your earlier map. The other one is kept too.");
  };
  // From an ad for one map style (e.g. the Victorian one): start a new visitor in that style, so the
  // map they see matches the ad. Also /create?style=<id>. Someone already making a map keeps theirs.
  useEffect(() => {
    const FROM_AD: Record<string, string> = { "vintage-heritage": "heritage", "vintage-antique": "antique" };
    const id = params.get("style") ?? FROM_AD[params.get("utm_content") ?? ""];
    const p = PRESETS.find((x) => x.id === id);
    if (!p) return;
    const t = setTimeout(() => {
      const ed = useEditor.getState();
      if (adExample(new URLSearchParams(params.toString()))) {
        try {
          sessionStorage.setItem("mapsie-style", p.id); // the example already shows it; keep it for their own trip
        } catch {}
        return;
      }
      if (ed.design.stops.length) return;
      ed.set(applyPreset(ed.design, p));
      // The Victorian style is modelled on British maps: open over Britain, as in the ad.
      if (p.id === "heritage") ed.setView({ ...ed.design.view, center: [-3.2, 54.6], zoom: 4.3 });
      try {
        sessionStorage.setItem("mapsie-style", p.id); // and keep it when they pick an example or describe a trip
      } catch {}
      trackEach("style_from_ad", { style: p.id });
      setToast(`You're designing in our ${p.tag ? `${p.tag} ` : ""}${p.name} style. Add your first stop to begin!`);
    }, 1200); // after a returning visitor's map has had the chance to come back
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Tapping the overview map on the poster opens its settings in the Style tab.
  useEffect(() => {
    const on = (e: Event) => {
      if (!String((e as CustomEvent<string>).detail).startsWith("style-")) return;
      setTab("style");
      setSheet((v) => (v === "peek" ? "half" : v));
      track("inset_tap");
      // The Style tab mounts its sections now: ask again once it's there.
      setTimeout(() => window.dispatchEvent(new CustomEvent("mapsie-open-section-again", { detail: (e as CustomEvent<string>).detail })), 60);
    };
    window.addEventListener("mapsie-open-section", on);
    return () => window.removeEventListener("mapsie-open-section", on);
  }, []);

  // How long the map takes to appear (phones on slow connections), and whether it ever does.
  useEffect(() => {
    // Timed from when the page started loading (so it includes download time on slow phones).
    const w = window as unknown as { __MAPSIE_DRAWN?: boolean };
    const iv = setInterval(() => {
      const ms = Math.round(performance.now());
      if (w.__MAPSIE_DRAWN) return clearInterval(iv), setMapDrawn(true), trackEach("map_ready", { ms });
      if (ms > 30_000) return clearInterval(iv), trackEach("map_ready", { ms, stuck: true });
    }, 250);
    return () => clearInterval(iv);
  }, []);

  // The timed "Save your map" pop-up is retired: shown 107 times from 28 Nov to 6 Dec with no emails saved,
  // and it covered the map just as their trip appeared. Emailing the map stays (♡ in the header, and the
  // "Not ready to order yet?" note after a few minutes). A code someone already has still counts down.
  const [saveOpen, setSaveOpen] = useState(false);
  const [offer, setOffer] = useState<MyOffer | null>(null);
  useEffect(() => {
    // Checked each second, but the editor only redraws when the code itself changes; the countdown
    // ticks on its own (OfferClock), so the whole editor isn't redrawn every second.
    const check = () => setOffer((was) => {
      const now = myOffer();
      return was?.code === now?.code && was?.expiresAt === now?.expiresAt ? was : now;
    });
    check();
    const t = setInterval(check, 1000);
    return () => clearInterval(t);
  }, []);
  // Christmas: visitors from our Facebook and Instagram ads unlock 10% off with their first place (XMAS_UNLOCK).
  // Asked for on the start cards (or a chip when they're closed); applied for them at checkout.
  const [unlock, setUnlock] = useState<"off" | "locked" | "done">("off");
  useEffect(() => {
    if (etsy || etsyTry || partnerMe || !xmasUnlockOn() || !fromMeta(location.search)) return setUnlock("off");
    setUnlock((u) => (u === "done" || myOffer()?.code === XMAS_UNLOCK.code ? "done" : "locked"));
  }, [etsy, etsyTry, partnerMe]);
  useEffect(() => {
    if (unlock === "locked") track("unlock_shown");
  }, [unlock]);
  useEffect(() => {
    // Their own place: any stop on a map that isn't our untouched example.
    if (unlock !== "locked" || !design.stops.length || exId) return;
    rememberOffer({ code: XMAS_UNLOCK.code, pct: XMAS_UNLOCK.pct, expiresAt: XMAS_UNLOCK.ends });
    setOffer(myOffer());
    setUnlock("done");
    track("unlock_done");
    setToast(`🎉 ${XMAS_UNLOCK.pct}% off unlocked! It comes off at checkout, until ${XMAS_UNLOCK.until}.`);
  }, [unlock, design.stops.length, exId]);
  const startCard = (design.stops.length === 0 && !startHidden) || (!!ex && !cardHidden && !exWarn);
  const unlockTap = () => (track("unlock_tap"), exId ? makeItYours("search") : startWith("search"));
  const unlockLine = unlock === "locked" && (
    <p className="mt-2 rounded-xl bg-coral/10 px-3 py-1.5 text-xs font-extrabold text-coral-dark">
      🎁 Add your first place and get {XMAS_UNLOCK.pct}% off your print · until {XMAS_UNLOCK.until}
    </p>
  );
  // Why people leave: what they'd done when the tab closed or went to the background.
  const leaveRef = useRef<Record<string, string | number | boolean>>({});
  leaveRef.current = { page: "editor", loadSec: Math.round(performance.now() / 1000), drawn: !!(typeof window !== "undefined" && (window as unknown as { __MAPSIE_DRAWN?: boolean }).__MAPSIE_DRAWN), stops: design.stops.length, stickers: design.stickers.length, tab, offer: !!offer, ordering: busy === "order", example: exId ?? "" };
  useEffect(() => trackLeave("leave", () => leaveRef.current), []);

  // The exit poll: once ever, to people who've added a stop but gone quiet for a minute (or, on a
  // computer, move to leave the page). Never over another pop-up, never after they've pressed Order.
  const [poll, setPoll] = useState(false);
  const pollBlocked = useRef(false);
  pollBlocked.current = saveOpen || emailOpen || wall || busy === "order";
  const pollArmed = design.stops.length > 0 && !exId && !etsy && !etsyTry && !partnerMe;
  useEffect(() => {
    if (!pollArmed) return;
    let seen = false;
    try {
      seen = !!localStorage.getItem("mapsie-poll");
    } catch {
      seen = true;
    }
    if (seen) return;
    const open = () => {
      if (pollBlocked.current) return void poke();
      try {
        localStorage.setItem("mapsie-poll", "1");
      } catch {}
      setPoll(true);
      cleanup();
    };
    let idle = setTimeout(open, 60_000);
    const poke = () => (clearTimeout(idle), (idle = setTimeout(open, 60_000)));
    const exitIntent = (e: MouseEvent) => e.clientY <= 0 && !e.relatedTarget && open();
    const events = ["pointerdown", "keydown", "wheel", "touchstart"] as const;
    events.forEach((n) => addEventListener(n, poke, { passive: true }));
    document.addEventListener("mouseout", exitIntent);
    const cleanup = () => {
      clearTimeout(idle);
      events.forEach((n) => removeEventListener(n, poke));
      document.removeEventListener("mouseout", exitIntent);
    };
    return cleanup;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pollArmed]);

  // A gentle, one-time offer to email the design to people who've started a map but
  // haven't ordered after a few minutes (not for Etsy buyers, who've already paid).
  const nudgeArmed = design.stops.length >= 2 && !etsy && !etsyTry && !exId;
  useEffect(() => {
    if (!nudgeArmed) return;
    try {
      if (localStorage.getItem("mapsie-email-nudge")) return;
    } catch {
      return;
    }
    const t = setTimeout(() => setEmailNudge(true), 3 * 60_000);
    return () => clearTimeout(t);
  }, [nudgeArmed]);
  const dismissNudge = () => {
    setEmailNudge(false);
    try {
      localStorage.setItem("mapsie-email-nudge", "1");
    } catch {}
  };

  // After a template or AI trip, tidy crowded items once the map has settled on its new framing.
  const tidyPending = useEditor((s) => s.tidyPending);
  useEffect(() => {
    if (!tidyPending) return;
    const t = setTimeout(() => useEditor.getState().tidyNow(), 1600);
    return () => clearTimeout(t);
  }, [tidyPending, design.view]);

  const share = async () => {
    setBusy("share");
    try {
      const id = await saveSnapshot(design);
      const url = `${location.origin}/d/${id}`;
      if (navigator.share && matchMedia("(pointer: coarse)").matches) await navigator.share({ title: design.title, url }).catch(() => {});
      else await navigator.clipboard.writeText(url).catch(() => {});
      track("shared");
      setToast("Link copied! Anyone with it can see your map.");
    } catch {
      setToast("Couldn't create a link, please try again.");
    }
    setBusy("");
  };

  const iconBtn = "w-9 h-9 grid place-items-center rounded-full text-ink/70 hover:text-ink hover:bg-ink/5 disabled:opacity-25 disabled:hover:bg-transparent transition";
  const textBtn = "inline-flex items-center gap-2 h-9 px-2 lg:px-3 rounded-full text-sm font-semibold text-ink/70 hover:text-ink hover:bg-ink/5 disabled:opacity-30 disabled:hover:bg-transparent transition";

  return (
    <div className="h-dvh flex flex-col">
      <header className="flex items-center justify-between gap-3 px-3 sm:px-6 h-14 sm:h-16 land:h-12 border-b border-ink/10 bg-cream">
        <Link href={etsyTry ? "/etsy/try" : "/"} className="font-display text-xl sm:text-2xl font-extrabold tracking-tight shrink-0">
          <Logo />
        </Link>
        <div className="flex items-center gap-1 sm:gap-2 min-w-0">
          <div className="flex items-center">
            <button title="Undo (Ctrl+Z)" aria-label="Undo" className={iconBtn} disabled={!past.length} onClick={store.undo}>
              <Icon name="undo" />
            </button>
            <button title="Redo (Ctrl+Shift+Z)" aria-label="Redo" className={iconBtn} disabled={!future.length} onClick={store.redo}>
              <Icon name="redo" />
            </button>
          </div>
          <span className="w-px h-6 bg-ink/10 mx-1 sm:mx-2 hidden sm:block" />
          <div className="flex items-center sm:gap-1">
            <button title="See it on a wall" className={textBtn} onClick={() => setWall(true)} disabled={!design.stops.length}>
              <Icon name="wall" />
              <span className="hidden lg:inline">On the wall</span>
            </button>
            {/* Etsy preview: no share page or account (both lead into the shop); "Save my design" keeps it */}
            {!etsyTry && <button title="Share a link" className={textBtn.replace("inline-flex", "hidden sm:inline-flex")} onClick={share} disabled={!!busy || !design.stops.length}>
              <Icon name="share" />
              <span className="hidden lg:inline">{busy === "share" ? "Sharing…" : "Share"}</span>
            </button>}
            {!etsy && !etsyTry && (
              <button title="Email this design to yourself" className={textBtn.replace("inline-flex", "hidden sm:inline-flex")} onClick={() => setEmailOpen(true)} disabled={!design.stops.length}>
                <span aria-hidden className="text-base leading-none">✉️</span>
                <span className="hidden lg:inline">Email me</span>
              </button>
            )}
            {!etsyTry && <button
              title={savedId && !dirty ? "Saved to your account" : me?.user ? "Save to your account" : "Sign in to save"}
              className={`${textBtn} ${savedId && !dirty ? "!opacity-100 text-coral-dark" : ""}`}
              onClick={save}
              disabled={busy === "save" || (!!savedId && !dirty)}
            >
              <Icon name="heart" className={savedId && !dirty ? "text-coral fill-coral" : ""} />
              <span className="hidden lg:inline">{busy === "save" ? "Saving…" : savedId && !dirty ? "Saved" : "Save"}</span>
            </button>}
            {partnerMe && (
              <button title={`Save this map to ${partnerMe.name}'s partner account`} className={`${textBtn} !opacity-100 text-coral-dark`} onClick={saveToPartner} disabled={busy === "partner" || !design.stops.length}>
                <span aria-hidden className="text-base leading-none">🏷️</span>
                <span className="hidden lg:inline">{busy === "partner" ? "Saving…" : `Save to ${partnerMe.name.length > 18 ? "partner" : partnerMe.name}`}</span>
              </button>
            )}
            {savedId && me?.user && (
              <button title="Save as a copy: try another style or layout without changing the original" className={textBtn} onClick={saveCopy} disabled={busy === "save"}>
                <span aria-hidden className="text-base leading-none">⧉</span>
                <span className="hidden lg:inline">Save a copy</span>
              </button>
            )}
            <button title="Start a new map" onClick={() => confirm("Start a fresh map? (You can undo this.)") && store.reset()} className={textBtn.replace("inline-flex", "hidden md:inline-flex")}>
              <Icon name="plus" />
              <span className="hidden lg:inline">New</span>
            </button>
          </div>
          <span className="w-px h-6 bg-ink/10 mx-1 sm:mx-2 hidden sm:block" />
          <label className={`${etsy || etsyTry ? "hidden" : "hidden sm:flex"} items-center rounded-full border border-ink/15 pl-2 pr-1 h-9 text-sm font-semibold text-ink/70 hover:border-ink/30 cursor-pointer`} title="Where should we ship it? Prices and printing are local to each country.">
            <select value={region} onChange={(e) => store.setRegion(e.target.value as typeof region)} aria-label="Ship to" className="bg-transparent outline-none cursor-pointer pr-1">
              {REGIONS.map((r) => (
                <option key={r.id} value={r.id}>{r.flag} {r.id === "GB" ? "UK" : r.id}</option>
              ))}
            </select>
          </label>
          {unlock === "locked" && !offer && !startCard && (
            <button onClick={unlockTap} className="ml-1 hidden sm:inline rounded-full border-2 border-coral/40 bg-white px-2.5 py-1 text-xs font-extrabold text-coral-dark whitespace-nowrap hover:border-coral">
              🎁 Add a place → {XMAS_UNLOCK.pct}% off
            </button>
          )}
          {offer && !etsy && !etsyTry && (
            <span title={`${offer.pct}% off with ${offer.code}, applied at checkout`} className="ml-1 hidden sm:inline rounded-full bg-coral/15 px-2 py-1 text-xs font-extrabold text-coral-dark tabular-nums whitespace-nowrap">
              −{offer.pct}% ⏱️ <OfferClock offer={offer} />
            </span>
          )}
          <button
            onClick={() => order()}
            disabled={!!busy || design.stops.length === 0}
            className="group ml-1 sm:ml-3 inline-flex items-center gap-2 h-10 sm:h-11 rounded-full bg-coral pl-4 pr-3 sm:pl-6 sm:pr-4 text-sm sm:text-base font-extrabold text-white shadow-lg shadow-coral/40 ring-1 ring-coral-dark/20 hover:bg-coral-dark hover:shadow-xl hover:shadow-coral/40 hover:-translate-y-px active:translate-y-0 disabled:opacity-40 disabled:shadow-none transition whitespace-nowrap"
          >
            {busy === "order" ? (
              "Saving…"
            ) : etsy || etsyTry ? (
              <>
                <span>{etsy ? "Send to print" : "Save my design"}</span>
                <span aria-hidden className="transition group-hover:translate-x-0.5">→</span>
              </>
            ) : (
              <>
                <span>
                  Order<span className="hidden sm:inline">{design.format === "digital" ? " file" : " print"}</span>
                </span>
                <span className="rounded-full bg-white/20 px-2 py-0.5 text-[13px] sm:text-sm">{money(region, price)}</span>
                <span aria-hidden className="transition group-hover:translate-x-0.5">→</span>
              </>
            )}
          </button>
          {etsyTry ? null : me?.user ? (
            <Link href="/account" title="My account" className="ml-1 sm:ml-2 shrink-0">
              {me.user.picture ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={me.user.picture} alt="My account" referrerPolicy="no-referrer" className="w-9 h-9 rounded-full ring-1 ring-ink/10" />
              ) : (
                <span className="grid place-items-center w-9 h-9 rounded-full bg-ink text-white font-semibold">{(me.user.name ?? me.user.email)[0].toUpperCase()}</span>
              )}
            </Link>
          ) : (
            me && (
              <Link href="/signin?next=/create" className="hidden sm:block land:hidden ml-1 sm:ml-2 text-sm font-semibold text-ink/60 hover:text-ink px-2 whitespace-nowrap">
                Sign in
              </Link>
            )
          )}
        </div>
      </header>
      {etsyTry && (
        <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 px-4 py-2 bg-sea/10 border-b border-sea/20 text-sm">
          <span>
            🧡 <b>Designing before you buy on Etsy.</b> Try any style, stickers and size. When you&apos;re happy, press <b>Save my design</b> for your code.
          </span>
          <button onClick={() => (setEtsyTry(false), router.push("/etsy/try"))} className="text-xs font-bold text-ink/50 underline hover:text-ink">How it works</button>
        </div>
      )}
      {etsy && (
        <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 px-4 py-2 bg-sea/10 border-b border-sea/20 text-sm">
          <span>
            🧡 <b>Etsy order {etsy.receiptId}</b>
            {etsy.of > 1 && <> · print {etsy.unit} of {etsy.of}</>} · {etsy.label}. Already paid: design your map, then press <b>Send to print</b>.
          </span>
          <button onClick={switchPrint} disabled={!!busy} className="text-xs font-bold text-coral-dark underline hover:text-ink">Change size or frame</button>
          <button onClick={leaveEtsy} className="text-xs font-bold text-ink/50 underline hover:text-ink">Not your order?</button>
        </div>
      )}

      <div className="flex-1 min-h-0 flex flex-col lg:flex-row land:flex-row">
        {/* poster stage */}
        <div ref={stage} className={`relative ${STAGE_H[sheet]} lg:h-auto lg:flex-1 land:h-auto land:flex-1 shrink-0 grid place-items-center bg-[radial-gradient(circle_at_30%_20%,#fff_0%,#f1e8da_70%)] overflow-hidden`}>
          {box.w > 0 && (
            <div
              className={`${pickMode ? "[&_canvas]:!cursor-crosshair" : ""} ${locked ? "touch-none [&_canvas]:!cursor-default" : ""}`}
              style={{ transform: `translate(${zoom.x}px, ${zoom.y}px) scale(${zoom.k})`, transformOrigin: "center", transition: "transform 60ms linear" }}
            >
              <FramedPoster
                frozen={locked}
                key={`${design.productId}-${design.orientation}-${design.layout}-${design.frame}`}
                design={design}
                width={posterW}
                zoomScale={zoom.k}
                editable
                selectedSticker={selectedSticker}
                selectedLabel={selectedLabel}
                fitRequest={fitRequest}
                handlers={{
                  onView: (view) => store.setView(view),
                  onLegSelect: (id) => (store.select(null), setSelectedLeg(id)),
                  onOffFrame: (names, loose) => {
                    setOffFrame((prev) => (prev.join("|") === names.join("|") ? prev : names));
                    setLoose(!!loose);
                  },
                  onStopMove: (id, lng, lat) => store.updateStop(id, { lng, lat }),
                  onStickerMove: (id, lng, lat) => store.updateSticker(id, { lng, lat }),
                  onStickerChange: (id, patch) => store.updateSticker(id, patch),
                  onStickerSelect: (id) => (setSelectedLeg(null), store.select(id)),
                  onLabelSelect: (id) => (setSelectedLeg(null), store.selectLabel(id)),
                  onLabelChange: (id, patch) => store.updateStop(id, patch),
                  onTextMove: (which, o) => store.set({ text: { ...useEditor.getState().design.text, [which === "title" ? "titleOffset" : "subtitleOffset"]: o } }),
                  onCompassMove: (at) => store.setTheme({ details: { ...useEditor.getState().design.theme.details, compassAt: at } }),
                  onDropSticker: (payload, lng, lat) => {
                    if (payload.startsWith("orig:")) {
                      const { style, palette } = design.originals;
                      store.addSticker({ kind: "original", name: payload.slice(5), origStyle: style, palette, src: "", lng, lat, size: 15, rotation: 0 });
                      return;
                    }
                    const [name, art] = payload.split("|") as [string, ArtStyleId];
                    store.addSticker({ kind: "sticker", name, art, src: stickerSrc(name, art), lng, lat, size: 9, rotation: 0 });
                  },
                  onMapClick: async (lng, lat) => {
                    if (!pickMode) {
                      if (tab === "trip") setToast("To add a stop by tapping, press “📍 Tap on the map” first");
                      return;
                    }
                    // Drop the pin straight away; fill in the place name when the lookup returns.
                    const st = useEditor.getState();
                    const id = st.addStopAt(lng, lat, "Finding place…");
                    const name = await reverseGeocode(lng, lat);
                    st.nameStopQuietly(id, name ?? "New stop");
                    if (!name) setToast("No town there. Rename the stop in the list if you like.");
                  },
                }}
              />
            </div>
          )}

          {/* (hidden while a sticker, name or leg is selected: its toolbar sits along the top) */}
          {design.stops.length > 0 && !selectedSticker && !selectedLabel && !selectedLeg && (
            <button
              onClick={() => setFullscreen(true)}
              title="See the whole print, full screen"
              aria-label="Full screen preview"
              className="absolute left-3 top-3 z-20 w-10 h-10 grid place-items-center rounded-full bg-white/95 text-ink shadow-lg hover:bg-cream"
            >
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" /></svg>
            </button>
          )}
          {placing && sheet === "peek" && (
            <button
              onClick={() => (setPlacing(false), setSheet("half"))}
              className="lg:hidden land:hidden absolute left-1/2 -translate-x-1/2 bottom-3 z-20 rounded-full bg-coral px-5 py-2.5 text-sm font-extrabold text-white shadow-lg shadow-coral/30"
            >
              ＋ Add another sticker
            </button>
          )}
          {/* (The example's card sits here until they've answered it.) */}
          <div className={`absolute right-3 bottom-3 z-20 flex flex-col items-end gap-2 ${ex && !cardHidden ? "hidden" : ""}`}>
            {locked && design.stops.length > 0 && (
              <div className="flex flex-col rounded-2xl bg-white shadow-lg overflow-hidden text-lg font-extrabold">
                <button title="Zoom in" aria-label="Zoom in" className="w-10 h-10 hover:bg-ink/5" onClick={() => setZoom((z) => ({ k: Math.min(5, z.k * 1.4), x: z.x * 1.4, y: z.y * 1.4 }))}>+</button>
                <button title="Zoom out" aria-label="Zoom out" className="w-10 h-10 hover:bg-ink/5 border-t border-ink/10" onClick={() => setZoom((z) => (z.k / 1.4 <= 1.01 ? { k: 1, x: 0, y: 0 } : { k: z.k / 1.4, x: z.x / 1.4, y: z.y / 1.4 }))}>−</button>
                <button title="Fit the poster" aria-label="Fit the poster" className="w-10 h-10 hover:bg-ink/5 border-t border-ink/10 text-sm" onClick={() => setZoom({ k: 1, x: 0, y: 0 })}>⤢</button>
              </div>
            )}
            {crowdCount > crowdAccepted && (
              <button
                onClick={() => {
                  const tidied = tidyDesign(useEditor.getState().design);
                  store.set(tidied);
                  const left = new Set(crowding({ ...useEditor.getState().design, ...tidied }).flat()).size + crowdedStickers({ ...useEditor.getState().design, ...tidied }).length;
                  setCrowdAccepted(left);
                  setToast(left ? "Tidied as much as we can. Tap a name or sticker on the map to move it by hand." : "Tidied: names, stickers and photos moved apart.");
                }}
                title="Move overlapping stops, names, stickers and photos apart (and shrink them a little if needed)"
                className="rounded-full bg-white px-4 py-2.5 text-sm font-extrabold text-ink shadow-lg hover:bg-cream"
              >
                ✨ Uncrowd ({crowdCount})
              </button>
            )}
            {/* Only when it would help: part of the trip is cut off, or the trip could fill more of the map. */}
            {design.stops.length > 0 && !locked && (offFrame.length > 0 || loose) && (
              <button
                onClick={fitTrip}
                title={offFrame.length ? "Part of your trip is off the print: bring it all back in" : "Zoom in so your trip fills the map"}
                className={`rounded-full px-4 py-2.5 text-sm font-extrabold shadow-lg transition ${offFrame.length ? "bg-coral text-white animate-pulse" : "bg-white text-ink hover:bg-cream"}`}
              >
                ⤢ <span className="hidden sm:inline">Fit map to trip</span><span className="sm:hidden">Fit trip</span>
              </button>
            )}
            {design.stops.length > 0 && (
            <button
              onClick={() => {
                setLocked((v) => !v);
                if (!locked) setToast("Framing locked. Pinch or use + to zoom in and rearrange labels and stickers.");
              }}
              title={locked ? "Unlock to move and zoom the map again" : "Lock the map's framing, then zoom in to edit"}
              aria-label={locked ? "Unlock framing" : "Lock framing"}
              className={`rounded-full w-11 h-11 sm:w-auto sm:h-auto sm:px-4 sm:py-2.5 grid sm:block place-items-center text-lg sm:text-sm font-extrabold shadow-lg transition ${locked ? "bg-ink text-white" : "bg-white text-ink hover:bg-cream"}`}
            >
              <span className="sm:hidden">{locked ? "🔒" : "🔓"}</span>
              <span className="hidden sm:inline">{locked ? "🔒 Framing locked" : "🔓 Lock framing"}</span>
            </button>
            )}
          </div>

          {roadsLoading > 0 && (
            <div className="absolute inset-0 z-10 grid place-items-center bg-cream/40 backdrop-blur-[1px] pointer-events-none" role="status" aria-live="polite">
              <div className="flex items-center gap-3 rounded-full bg-white px-5 py-3 shadow-xl font-extrabold text-sm">
                <span className="w-5 h-5 rounded-full border-2 border-coral/30 border-t-coral animate-spin" aria-hidden />
                🚗 Plotting the roads ({roadsLoading} {roadsLoading === 1 ? "drive" : "drives"})…
              </div>
            </div>
          )}

          {labelStop && (
            <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 flex items-center gap-1 rounded-full bg-ink text-white px-2 py-1.5 shadow-xl text-sm font-bold max-w-[96%] overflow-x-auto">
              <span className="px-2 opacity-60 whitespace-nowrap max-w-32 truncate">“{labelStop.name}”</span>
              {design.markers.style === "sticker" && (
                <button className="px-3 py-1 rounded-full bg-coral hover:bg-coral-dark whitespace-nowrap" onClick={() => setTab("stickers")}>🎨 {labelStop.marker ? "Change sticker" : "Choose sticker"}</button>
              )}
              <span className="text-[11px] uppercase tracking-wider opacity-50 pl-1">{design.markers.style === "sticker" ? "Size" : "Pin"}</span>
              <button title="Smaller pin" className="px-2.5 py-1 rounded-full hover:bg-white/15" onClick={() => store.updateStop(labelStop.id, { markerScale: Math.max(0.25, (labelStop.markerScale ?? 1) / 1.2) }, `msize-${labelStop.id}`)}>−</button>
              <button title="Bigger pin" className="px-2.5 py-1 rounded-full hover:bg-white/15" onClick={() => store.updateStop(labelStop.id, { markerScale: Math.min(3, (labelStop.markerScale ?? 1) * 1.2) }, `msize-${labelStop.id}`)}>+</button>
              <span className="w-px h-5 bg-white/20 mx-1" />
              {labelStop.showLabel ? (
                <>
                  <span className="text-[11px] uppercase tracking-wider opacity-50 pl-1">Name</span>
                  <button title="Smaller name" className="px-2.5 py-1 rounded-full hover:bg-white/15" onClick={() => store.updateStop(labelStop.id, { labelScale: Math.max(0.25, (labelStop.labelScale ?? 1) / 1.15) }, `lsize-${labelStop.id}`)}>A−</button>
                  <button title="Bigger name" className="px-2.5 py-1 rounded-full hover:bg-white/15 text-base" onClick={() => store.updateStop(labelStop.id, { labelScale: Math.min(4, (labelStop.labelScale ?? 1) * 1.15) }, `lsize-${labelStop.id}`)}>A+</button>
                  <button title="Hide this name" className="px-2.5 py-1 rounded-full hover:bg-white/15 whitespace-nowrap" onClick={() => store.updateStop(labelStop.id, { showLabel: false })}>Hide</button>
                </>
              ) : (
                <button className="px-3 py-1 rounded-full hover:bg-white/15 whitespace-nowrap" onClick={() => store.updateStop(labelStop.id, { showLabel: true })}>Show name</button>
              )}
              <span className="w-px h-5 bg-white/20 mx-1" />
              <button title="Back to the standard size and position" className="px-2.5 py-1 rounded-full hover:bg-white/15 whitespace-nowrap" onClick={() => store.updateStop(labelStop.id, { labelOffset: undefined, labelScale: undefined, markerScale: undefined })}>↺ Reset</button>
              <button className="px-3 py-1 rounded-full hover:bg-white/15 opacity-70" onClick={() => store.selectLabel(null)}>Done</button>
            </div>
          )}

          {sel?.kind === "text" && fxMenu && (
            <div className="absolute top-16 left-1/2 -translate-x-1/2 z-30 w-[min(30rem,94%)] rounded-3xl bg-white shadow-2xl p-4 space-y-3" role="dialog" aria-label="Text effect">
              <div className="grid grid-cols-3 gap-2">
                {EFFECTS.map((e) => {
                  const on = (sel.effect ?? "glow") === e.id;
                  return (
                    <button
                      key={e.id}
                      onClick={() => store.updateSticker(sel.id, { effect: e.id, effectColor: e.id === (sel.effect ?? "glow") ? sel.effectColor : undefined })}
                      className={`rounded-2xl border-2 px-2 pt-2 pb-1.5 transition ${on ? "border-coral bg-coral/5" : "border-ink/10 hover:border-ink/30"}`}
                      style={{ background: on ? undefined : "#cfe0e6" }}
                    >
                      <span className="block text-2xl leading-tight" style={{ fontFamily: fontCss(sel.font ?? "caveat"), fontWeight: fontBold(sel.font ?? "caveat"), color: sel.color ?? design.theme.colors.ink, ...e.preview }}>
                        Aa
                      </span>
                      <span className="block text-[11px] font-bold text-ink/60 mt-0.5">{e.label}</span>
                    </button>
                  );
                })}
              </div>
              {(sel.effect ?? "glow") !== "none" && (
                <div className="flex items-center gap-3 text-sm font-semibold">
                  <label className="flex items-center gap-2">
                    Colour
                    <input
                      type="color"
                      value={sel.effectColor ?? ((sel.effect ?? "glow") === "shadow" ? "#000000" : (sel.effect ?? "glow") === "neon" ? (sel.color ?? "#ff6b4a") : "#ffffff")}
                      onChange={(e) => store.updateSticker(sel.id, { effectColor: e.target.value }, `fxcolor-${sel.id}`)}
                      className="w-8 h-8 rounded-full border-0 p-0 bg-transparent cursor-pointer"
                    />
                  </label>
                  <label className="flex flex-1 items-center gap-2">
                    Strength
                    <input
                      type="range"
                      min={0.25}
                      max={3}
                      step={0.05}
                      value={sel.effectSize ?? 1}
                      onChange={(e) => store.updateSticker(sel.id, { effectSize: Number(e.target.value) }, `fxsize-${sel.id}`)}
                      className="flex-1 accent-coral"
                    />
                  </label>
                </div>
              )}
              <div className="text-right">
                <button onClick={() => setFxMenu(false)} className="text-sm font-bold text-ink/60 hover:text-ink">Done</button>
              </div>
            </div>
          )}

          {sel?.kind === "text" && fontMenu && (
            <div className="absolute top-16 left-1/2 -translate-x-1/2 z-30 w-[min(30rem,94%)] max-h-[60%] overflow-y-auto rounded-3xl bg-white shadow-2xl p-3 grid grid-cols-2 sm:grid-cols-3 gap-2" role="listbox" aria-label="Fonts">
              {FONTS.map((f) => (
                <button
                  key={f.id}
                  role="option"
                  aria-selected={(sel.font ?? "caveat") === f.id}
                  onClick={() => {
                    store.updateSticker(sel.id, { font: f.id });
                    setFontMenu(false);
                  }}
                  className={`rounded-2xl border-2 px-3 py-2 text-left transition ${(sel.font ?? "caveat") === f.id ? "border-coral bg-coral/5" : "border-ink/10 hover:border-ink/30"}`}
                >
                  <span className="block text-lg leading-tight truncate" style={{ fontFamily: f.css, fontWeight: f.bold }}>{sel.text?.trim() || "Best day ever!"}</span>
                  <span className="block text-[11px] font-bold text-ink/50">{f.name}</span>
                </button>
              ))}
            </div>
          )}

          {legStop && legIndex > 0 && !sel && (
            <div className="absolute top-3 left-1/2 -translate-x-1/2 z-30 flex items-center gap-1 rounded-full bg-ink text-white px-2 py-1.5 shadow-xl text-sm font-bold max-w-[96%] overflow-x-auto">
              <span className="px-2 whitespace-nowrap opacity-80">{design.stops[legIndex - 1].name} → {legStop.name}</span>
              {MODES.map((m) => (
                <button
                  key={m.id}
                  title={m.label}
                  onClick={() => store.updateStop(legStop.id, { arriveBy: m.id, vehicle: undefined })}
                  className={`w-8 h-8 shrink-0 grid place-items-center rounded-full ${(legStop.arriveBy ?? "plane") === m.id ? "bg-coral" : "hover:bg-white/15"}`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={m.icon} alt={m.label} className="w-5 h-5" />
                </button>
              ))}
              <span className="w-px h-5 bg-white/20 mx-1 shrink-0" />
              <button title="Smaller" className="w-8 h-8 shrink-0 rounded-full hover:bg-white/15" onClick={() => store.updateStop(legStop.id, { iconScale: Math.max(0.4, +((legStop.iconScale ?? 1) - 0.15).toFixed(2)) }, `iconScale-${legStop.id}`)}>−</button>
              <button title="Bigger" className="w-8 h-8 shrink-0 rounded-full hover:bg-white/15" onClick={() => store.updateStop(legStop.id, { iconScale: Math.min(2.5, +((legStop.iconScale ?? 1) + 0.15).toFixed(2)) }, `iconScale-${legStop.id}`)}>+</button>
              <button title="Hide this icon" className="px-3 py-1 shrink-0 rounded-full hover:bg-white/15" onClick={() => (store.updateStop(legStop.id, { hideIcon: true }), setSelectedLeg(null), setToast("Icon hidden. Bring it back under Trip → Route."))}>Hide</button>
              <button className="px-3 py-1 shrink-0 rounded-full hover:bg-white/15 opacity-70" onClick={() => setSelectedLeg(null)}>Done</button>
            </div>
          )}
          {sel && phone && (
            <div className="absolute top-3 left-1/2 -translate-x-1/2 z-30 flex items-center gap-1 rounded-full bg-ink text-white px-2 py-1.5 shadow-xl text-sm font-bold max-w-[96%]">
              <button onClick={() => setEditingSticker(true)} className="rounded-full bg-coral px-4 py-1.5 font-extrabold whitespace-nowrap">✏️ Edit sticker</button>
              <button title="Duplicate" aria-label="Duplicate" className="px-3 py-1 rounded-full hover:bg-white/15" onClick={() => store.addSticker({ ...sel, lng: sel.lng + 40 * (360 / (512 * 2 ** design.view.zoom)) })}>⧉</button>
              <button title="Delete" aria-label="Delete" className="px-3 py-1 rounded-full hover:bg-coral" onClick={() => store.removeSticker(sel.id)}>🗑</button>
              <button className="px-3 py-1 rounded-full hover:bg-white/15 opacity-70" onClick={() => store.select(null)}>Done</button>
            </div>
          )}
          {sel && !phone && (
            <div className="absolute top-3 left-1/2 -translate-x-1/2 flex items-center gap-1 rounded-full bg-ink text-white px-2 py-1.5 shadow-xl text-sm font-bold max-w-[96%] overflow-x-auto">
              {sel.kind === "text" && (
                <>
                  <input
                    autoFocus
                    value={sel.text ?? ""}
                    onChange={(e) => store.updateSticker(sel.id, { text: e.target.value }, `text-${sel.id}`)}
                    className="bg-white/10 rounded-full px-3 py-1 outline-none w-40 placeholder:text-white/40"
                    placeholder="Type your note"
                  />
                  <span className="relative">
                    <button
                      onClick={() => {
                        setFontMenu((v) => !v);
                        setFxMenu(false);
                      }}
                      className="bg-white/10 rounded-full px-3 py-1 whitespace-nowrap"
                      style={{ fontFamily: fontCss(sel.font ?? "caveat"), fontWeight: fontBold(sel.font ?? "caveat") }}
                      aria-haspopup="listbox"
                      aria-expanded={fontMenu}
                    >
                      {FONTS.find((f) => f.id === (sel.font ?? "caveat"))?.name ?? "Font"} ▾
                    </button>
                  </span>
                  <button
                    onClick={() => {
                      setFxMenu((v) => !v);
                      setFontMenu(false);
                    }}
                    className="bg-white/10 rounded-full px-3 py-1 whitespace-nowrap"
                    aria-haspopup="dialog"
                    aria-expanded={fxMenu}
                  >
                    ✨ {EFFECTS.find((e) => e.id === (sel.effect ?? "glow"))?.label} ▾
                  </button>
                  <input type="color" value={sel.color ?? design.theme.colors.ink} onChange={(e) => store.updateSticker(sel.id, { color: e.target.value }, `color-${sel.id}`)} className="w-7 h-7 rounded-full bg-transparent border-0 p-0" />
                  <label className="flex items-center gap-1.5 bg-white/10 rounded-full pl-2.5 pr-3 py-1 whitespace-nowrap" title="Curve the text">
                    <span aria-hidden>{(sel.curve ?? 0) < 0 ? "◡" : "◠"}</span>
                    <input
                      type="range"
                      min={-100}
                      max={100}
                      step={5}
                      value={sel.curve ?? 0}
                      onChange={(e) => store.updateSticker(sel.id, { curve: Number(e.target.value) || undefined }, `curve-${sel.id}`)}
                      onDoubleClick={() => store.updateSticker(sel.id, { curve: undefined })}
                      aria-label="Curve"
                      className="w-20 accent-coral"
                    />
                  </label>
                  <span className="w-px h-5 bg-white/20 mx-1" />
                </>
              )}
              {sel.kind === "photo" && (() => {
                const look = photoLook(sel);
                const colours = [...PHOTO_BORDER_COLOURS, { id: design.theme.colors.accent, label: "Map accent" }, { id: design.theme.colors.ink, label: "Map ink" }];
                const pick = "bg-white/10 rounded-full px-2 py-1 outline-none";
                return (
                  <>
                    <select title="Shape" value={look.shape} onChange={(e) => store.updateSticker(sel.id, { photoShape: e.target.value as PhotoShape })} className={pick}>
                      {PHOTO_SHAPES.map((x) => <option key={x.id} value={x.id} className="text-ink">{x.label}</option>)}
                    </select>
                    <select title="Border" value={sel.photoBorder ?? "classic"} onChange={(e) => store.updateSticker(sel.id, { photoBorder: e.target.value as PhotoBorder })} className={pick}>
                      {PHOTO_BORDERS.map((x) => <option key={x.id} value={x.id} className="text-ink">{x.label}</option>)}
                    </select>
                    {look.border !== "none" && (
                      <span className="flex items-center gap-1" title="Border colour">
                        {colours.map((c) => (
                          <button
                            key={c.label}
                            title={c.label}
                            onClick={() => store.updateSticker(sel.id, { photoBorderColor: c.id })}
                            className={`w-5 h-5 rounded-full border ${look.colour.toLowerCase() === c.id.toLowerCase() ? "ring-2 ring-coral border-white" : "border-white/40"}`}
                            style={{ background: c.id }}
                          />
                        ))}
                      </span>
                    )}
                    <select title="Photo style" value={sel.photoFilter ?? "none"} onChange={(e) => store.updateSticker(sel.id, { photoFilter: e.target.value as PhotoFilter })} className={pick}>
                      {PHOTO_FILTERS.map((x) => <option key={x.id} value={x.id} className="text-ink">{x.label}</option>)}
                    </select>
                    <span className="w-px h-5 bg-white/20 mx-1" />
                  </>
                );
              })()}
              {sel.kind === "original" && sel.name && (
                <>
                  <select
                    title="Style"
                    value={sel.origStyle ?? "papercut"}
                    onChange={(e) => store.updateSticker(sel.id, { origStyle: e.target.value as OriginalStyle, palette: "auto" })}
                    className="bg-white/10 rounded-full px-2 py-1 outline-none"
                  >
                    {stylesFor(sel.name).map((s) => (
                      <option key={s} value={s} className="text-ink">{STYLE_LABELS[s]}</option>
                    ))}
                  </select>
                  {Object.keys(PALETTE_NAMES[sel.origStyle ?? "papercut"]).length > 0 && (
                  <select
                    title="Colours"
                    value={sel.palette ?? "auto"}
                    onChange={(e) => store.updateSticker(sel.id, { palette: e.target.value })}
                    className="bg-white/10 rounded-full px-2 py-1 outline-none"
                  >
                    <option value="auto" className="text-ink">Match map</option>
                    {(getOriginal(sel.name)?.[(sel.origStyle === "handcoloured" ? "papercut" : sel.origStyle === "line" ? "line" : "papercut") as "papercut" | "line"] ?? []).map((p: string) => (
                      <option key={p} value={p} className="text-ink">{PALETTE_NAMES[sel.origStyle ?? "papercut"][p] ?? p}</option>
                    ))}
                  </select>
                  )}
                  <span className="w-px h-5 bg-white/20 mx-1" />
                </>
              )}
              {sel.kind === "sticker" && sel.name && (
                <>
                  <select
                    title="Art style for this sticker"
                    value={sel.art ?? design.stickerStyle}
                    onChange={(e) => store.updateSticker(sel.id, { art: e.target.value as ArtStyleId, src: stickerSrc(sel.name!, e.target.value as ArtStyleId) })}
                    className="bg-white/10 rounded-full px-2 py-1 outline-none"
                  >
                    {ART_STYLES.map((a) => <option key={a.id} value={a.id} className="text-ink">{a.name}</option>)}
                  </select>
                  <span className="w-px h-5 bg-white/20 mx-1" />
                </>
              )}
              <button title="Duplicate" className="px-3 py-1 rounded-full hover:bg-white/15" onClick={() => store.addSticker({ ...sel, lng: sel.lng + 40 * (360 / (512 * 2 ** design.view.zoom)) })}>⧉</button>
              <button title="Bring to front" className="px-3 py-1 rounded-full hover:bg-white/15" onClick={() => { store.removeSticker(sel.id); store.addSticker({ ...sel }); }}>⬆</button>
              <button title="Delete" className="px-3 py-1 rounded-full hover:bg-coral" onClick={() => store.removeSticker(sel.id)}>🗑</button>
              <button className="px-3 py-1 rounded-full hover:bg-white/15 opacity-70" onClick={() => store.select(null)}>Done</button>
            </div>
          )}

          {!mapDrawn && design.stops.length === 0 && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={waitPrint} alt="" aria-hidden className="absolute inset-0 m-auto max-h-[70%] max-w-[92%] w-auto h-auto object-contain rounded-xl shadow-xl opacity-90 pointer-events-none z-[5]" />
          )}
          {design.stops.length === 0 && !startHidden && (
            <div className="absolute inset-x-3 top-1/2 -translate-y-1/2 z-10 mx-auto max-w-sm rounded-3xl bg-white/95 backdrop-blur p-5 shadow-2xl text-center">
              <div className="font-display text-xl sm:text-2xl font-extrabold">Where did you go?</div>
              <p className="mt-1 text-sm text-ink/60">Add your stops and we&apos;ll draw your route. It takes about a minute.</p>
              {unlockLine}
              <div className="mt-4 grid gap-2">
                <button className="rounded-full bg-coral px-5 py-3 font-extrabold text-white shadow-lg shadow-coral/30" onClick={() => startWith("describe")}>✨ Describe your trip</button>
                <button className="rounded-full border-2 border-ink/15 px-5 py-2.5 font-extrabold" onClick={() => startWith("search")}>📍 Add your first stop</button>
                <button className="text-sm font-bold text-ink/60 underline py-1" onClick={() => startWith("example")}>or start from an example trip</button>
              </div>
            </div>
          )}
          {ex && !cardHidden && !exWarn && !sel && !selectedLabel && !selectedLeg && (
            <div className="absolute inset-x-3 bottom-3 z-20 mx-auto max-w-sm rounded-3xl bg-white/95 backdrop-blur p-4 shadow-2xl text-center">
              <button aria-label="Hide this card" className="absolute right-1 top-1 grid h-9 w-9 place-items-center text-lg font-bold text-ink/40" onClick={() => makeItYours("keep")}>×</button>
              <div className="font-display text-lg font-extrabold">{ex.kind === "city" ? "See your own city like this" : "Make this map yours"}</div>
              <p className="mt-0.5 text-xs text-ink/60">
                {ex.kind === "city"
                  ? `This one is our example, ${ex.shows}. Type your city, town or village and we'll redraw it.`
                  : `This one is our example, ${ex.shows}. Swap in your own trip${ex.keepStyle ? " and keep the style" : ""}: it takes about a minute.`}
              </p>
              {unlockLine}
              <div className="mt-3 grid grid-cols-2 gap-2">
                <button className="rounded-full bg-coral px-3 py-2.5 text-sm font-extrabold text-white shadow-lg shadow-coral/30" onClick={() => makeItYours(ex.kind === "city" ? "search" : "describe")}>
                  {ex.kind === "city" ? "📍 Type my city" : "✨ Describe my trip"}
                </button>
                <button className="rounded-full border-2 border-ink/15 px-3 py-2 text-sm font-extrabold" onClick={() => makeItYours(ex.kind === "city" ? "describe" : "search")}>
                  {ex.kind === "city" ? "✨ Describe a trip" : "📍 Add my stops"}
                </button>
              </div>
            </div>
          )}
          {exWarn && ex && (
            <div className="absolute inset-x-3 top-1/2 -translate-y-1/2 z-30 mx-auto max-w-sm rounded-3xl bg-white p-5 shadow-2xl text-center" role="alertdialog" aria-label="This map is our example">
              <div className="font-display text-xl font-extrabold">{ex.kind === "city" ? "Want your own city on it?" : "Want your own trip on it?"}</div>
              <p className="mt-2 text-sm text-ink/70">
                This map is our example, {ex.shows}. {ex.kind === "city" ? "Type your city or town and we'll redraw it in the same style." : "Swap in your own places first: it takes about a minute."}
              </p>
              <div className="mt-4 grid gap-2">
                <button className="rounded-full bg-coral px-5 py-3 font-extrabold text-white" onClick={() => makeItYours(ex.kind === "city" ? "search" : "describe")}>
                  {ex.kind === "city" ? "📍 Type my city" : "✨ Describe my trip"}
                </button>
                <button className="rounded-full border-2 border-ink/15 px-5 py-2.5 font-extrabold" onClick={() => order(true)}>{etsy ? "Send the example to print" : "Order the example as it is"}</button>
                <button className="text-sm font-bold text-ink/50 underline" onClick={() => setExWarn(false)}>Keep looking</button>
              </div>
            </div>
          )}
          {offFrame.length > 0 && design.stops.length > 0 && !offWarn && (
            <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2 rounded-full bg-white px-4 py-2 shadow-lg text-xs sm:text-sm font-bold max-w-[92%]">
              <span className="truncate">⚠️ {offFrame.length === 1 ? `${offFrame[0]} is` : `${offFrame.length} stops are`} off the printed map</span>
              <button onClick={fitTrip} className="shrink-0 rounded-full bg-coral px-3 py-1 text-white font-extrabold">Fit</button>
            </div>
          )}
          {offWarn && (
            <div className="absolute inset-x-3 top-1/2 -translate-y-1/2 z-30 mx-auto max-w-sm rounded-3xl bg-white p-5 shadow-2xl text-center" role="alertdialog" aria-label="Part of your trip is off the map">
              <div className="font-display text-xl font-extrabold">Part of your trip won&apos;t be printed</div>
              <p className="mt-2 text-sm text-ink/70">
                {offFrame.length === 1 ? offFrame[0] : `${offFrame.slice(0, 3).join(", ")}${offFrame.length > 3 ? ` and ${offFrame.length - 3} more` : ""}`} {offFrame.length === 1 ? "is" : "are"} outside the map area, so {offFrame.length === 1 ? "it" : "they"} won&apos;t appear on your print.
              </p>
              <div className="mt-4 grid gap-2">
                <button className="rounded-full bg-coral px-5 py-3 font-extrabold text-white" onClick={fitTrip}>⤢ Fit map to trip</button>
                <button className="rounded-full border-2 border-ink/15 px-5 py-2.5 font-extrabold" onClick={() => order(true)}>Order as it is</button>
                <button className="text-sm font-bold text-ink/50 underline" onClick={() => setOffWarn(false)}>Keep editing</button>
              </div>
            </div>
          )}
          {toast && (
            <div className={`absolute ${placing && sheet === "peek" ? "bottom-20" : "bottom-5"} left-1/2 -translate-x-1/2 w-max max-w-[calc(100%-2rem)] rounded-2xl bg-ink text-white px-5 py-2.5 shadow-lg text-sm font-bold text-center z-30`}>{toast}</div>
          )}
        </div>

        {/* sidebar */}
        <aside className="flex-1 lg:flex-none lg:w-[400px] land:flex-none land:w-[46%] min-h-0 border-t lg:border-t-0 lg:border-l land:border-t-0 land:border-l border-ink/5 bg-cream flex flex-col">
          {/* phone only: drag the handle up for a bigger panel, down for a bigger map; or tap it */}
          <div
            className="lg:hidden land:hidden flex items-center justify-center gap-2 pt-2 pb-1 touch-none select-none cursor-grab active:cursor-grabbing"
            onPointerDown={(e) => {
              sheetDrag.current = { y: e.clientY };
              (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
            }}
            onPointerUp={(e) => {
              const start = sheetDrag.current;
              sheetDrag.current = null;
              if (!start) return;
              const dy = e.clientY - start.y;
              const order: Sheet[] = ["peek", "half", "full"];
              const i = order.indexOf(sheet);
              if (Math.abs(dy) < 10) setSheet(sheet === "full" ? "half" : "full");
              else setSheet(order[Math.max(0, Math.min(2, i + (dy < 0 ? (dy < -120 ? 2 : 1) : dy > 120 ? -2 : -1)))]);
            }}
            role="button"
            aria-label={sheet === "full" ? "Show more of the map" : "Make the editing panel bigger"}
          >
            <span className="block h-1.5 w-12 rounded-full bg-ink/25" />
            <span className="text-[11px] font-bold text-ink/40">{sheet === "full" ? "▾ Show map" : "▴ More room"}</span>
          </div>
          <nav className="flex gap-1 p-2 border-b border-ink/5 bg-cream">
            {TABS.map((t) => (
              <button
                key={t.id}
                onClick={() => {
                  setTab(t.id);
                  if (sheet === "peek") setSheet("half");
                }}
                className={`flex-1 rounded-xl py-2 land:py-1 text-xs font-semibold tracking-wide transition ${tab === t.id ? "bg-white shadow-sm text-ink" : "text-ink/45 hover:text-ink"}`}
              >
                <div className="text-lg leading-none mb-1 land:mb-0 land:text-base">{t.icon}</div>
                {t.label}
              </button>
            ))}
          </nav>
          <div className="flex-1 overflow-y-auto p-4 sm:p-5">
            {tab === "trip" && <TripPanel pickMode={pickMode} setPickMode={setPickMode} />}
            {tab === "style" && <StylePanel />}
            {tab === "stickers" && <StickersPanel />}
            {tab === "text" && <TextPanel />}
            {tab === "size" && <SizePanel />}
          </div>
          {/* Phones: once the map is theirs, the next step and the order button sit under their thumb. */}
          {design.stops.length > 0 && !exId && (
            <div className="lg:hidden land:hidden flex gap-2 border-t border-ink/10 bg-cream px-3 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
              {NEXT[tab] && (
                <button
                  onClick={() => {
                    const to = NEXT[tab]!;
                    track("next_step", { from: tab, to });
                    setTab(to);
                    if (sheet === "peek") setSheet("half");
                  }}
                  className="shrink-0 rounded-full border-2 border-ink/15 bg-white px-4 py-2.5 text-sm font-extrabold"
                >
                  Next: {TABS.find((t) => t.id === NEXT[tab])!.label} →
                </button>
              )}
              <button
                onClick={() => (track("order_bar", { tab }), order())}
                disabled={!!busy}
                className="flex-1 rounded-full bg-coral py-2.5 text-sm font-extrabold text-white shadow-lg shadow-coral/30 disabled:opacity-50 whitespace-nowrap"
              >
                {busy === "order" ? "Saving…" : etsy ? "Send to print →" : etsyTry ? "Save my design →" : `Order · ${money(region, price)} →`}
              </button>
            </div>
          )}
        </aside>
      </div>

      {emailOpen && (
        <EmailDesign
          save={() => saveSnapshot(design)}
          onClose={() => setEmailOpen(false)}
          onSent={() => {
            setEmailOpen(false);
            dismissNudge();
            setToast("Sent! Check your inbox for the link to your map.");
          }}
        />
      )}
      {unlock === "locked" && !offer && !startCard && (
        <button onClick={unlockTap} className="sm:hidden fixed right-3 top-[64px] z-30 rounded-full border-2 border-coral bg-white px-3 py-1 text-xs font-extrabold text-coral-dark shadow-lg">
          🎁 Add a place → {XMAS_UNLOCK.pct}% off
        </button>
      )}
      {offer && !etsy && !etsyTry && (
        // On phones the header is full, so the countdown sits just under it.
        <div className="sm:hidden fixed right-3 top-[64px] z-30 rounded-full bg-coral px-3 py-1 text-xs font-extrabold text-white shadow-lg tabular-nums pointer-events-none">
          {offer.pct}% off · ⏱️ <OfferClock offer={offer} />
        </div>
      )}
      {sel && phone && editingSticker && (
        <StickerEditor
          sticker={sel}
          design={design}
          effects={EFFECTS}
          onChange={(patch, key) => store.updateSticker(sel.id, patch, key)}
          onDuplicate={() => (store.addSticker({ ...sel, lng: sel.lng + 40 * (360 / (512 * 2 ** design.view.zoom)) }), setToast("Duplicated: the copy is next to it on the map."))}
          onFront={() => (store.removeSticker(sel.id), store.addSticker({ ...sel }))}
          onDelete={() => (store.removeSticker(sel.id), setEditingSticker(false))}
          onClose={() => setEditingSticker(false)}
        />
      )}
      {poll && !saveOpen && !emailOpen && (
        <ExitPoll onClose={() => setPoll(false)} context={{ stops: design.stops.length, stickers: design.stickers.length, tab }} />
      )}
      {prev && !saveOpen && (
        <div className="fixed left-3 right-3 sm:right-auto bottom-20 lg:bottom-6 z-40 sm:max-w-sm rounded-2xl bg-white p-3 shadow-xl border border-ink/10 text-sm flex items-center gap-2">
          <span className="flex-1">Your earlier map <b>{prev.title || prev.stops[0]?.name}</b> is saved.</span>
          <button onClick={restorePrevious} className="rounded-full bg-ink px-3 py-1.5 font-extrabold text-white whitespace-nowrap">Open it</button>
          <button onClick={() => setPrev(null)} aria-label="Dismiss" className="px-1 text-lg text-ink/40">×</button>
        </div>
      )}
      {saveOpen && !emailOpen && (
        <SaveOffer
          save={() => saveSnapshot(design)}
          onClose={() => setSaveOpen(false)}
          onSaved={(o) => {
            setSaveOpen(false);
            try {
              localStorage.setItem("mapsie-saved-email", "1");
              localStorage.setItem("mapsie-email-nudge", "1");
            } catch {}
            setOffer(o);
            setToast(o ? `Saved! Check your inbox. Your ${o.pct}% off is applied when you order in the next hour.` : "Saved! Check your inbox for the link to your map.");
          }}
        />
      )}
      {emailNudge && !emailOpen && !saveOpen && (
        <div className="fixed left-3 bottom-20 lg:bottom-6 z-40 max-w-xs rounded-2xl bg-white p-4 shadow-xl border border-ink/10 text-sm space-y-2">
          <div className="font-extrabold">Not ready to order yet?</div>
          <p className="text-ink/60">Email yourself this map to finish later, on any device.</p>
          <div className="flex gap-2">
            <button onClick={() => (setEmailOpen(true), dismissNudge())} className="rounded-full bg-coral px-3 py-1.5 font-extrabold text-white">Email it to me</button>
            <button onClick={dismissNudge} className="rounded-full px-3 py-1.5 font-bold text-ink/50">No thanks</button>
          </div>
        </div>
      )}
      {fullscreen && <FullScreenPreview design={design} onClose={() => setFullscreen(false)} />}
      {wall && (
        <div className="fixed inset-0 z-50 bg-ink/60 backdrop-blur-sm grid place-items-center p-4" onClick={() => setWall(false)}>
          <div className="w-full max-w-4xl rounded-3xl bg-cream p-4 sm:p-6 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-display text-2xl font-extrabold">How it&apos;ll look at home</h2>
              <button onClick={() => setWall(false)} className="w-9 h-9 rounded-full hover:bg-ink/5 font-bold">✕</button>
            </div>
            <WallPreview design={design} />
            <div className="mt-4 flex justify-end gap-2">
              <button onClick={() => { setWall(false); setTab("size"); }} className="rounded-full border-2 border-ink/15 px-5 py-2.5 font-bold">Change size or frame</button>
              <button onClick={() => order()} className="rounded-full bg-coral px-5 py-2.5 font-extrabold text-white">{etsy ? "Send to print" : etsyTry ? "Save my design" : `Order · ${money(region, price)}`}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/** The time left on their code, ticking by itself so the editor around it isn't redrawn each second. */
function OfferClock({ offer }: { offer: MyOffer }) {
  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, []);
  return <>{countdown(offer)}</>;
}
