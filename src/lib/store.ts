"use client";
import { tidyDesign } from "./legibility";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { nanoid } from "nanoid";
import { normalizeDesign, type Design, type Stop, type Sticker } from "./types";
import { PRESETS, themeFromPreset } from "./themes";
import { fetchRoads, followsRoads, guessMode, legKey } from "./geo";
import { guessRegion, type RegionId } from "./products";
import { templateStops, type TripTemplate } from "./templates";
import { suggestedStyleFor, stickerSrc, type ArtStyleId } from "./stickers";
import { exampleOf, startOwnTrip } from "./adExamples";

export function newDesign(): Design {
  return normalizeDesign({
    id: nanoid(10),
    title: "Our Big Adventure",
    subtitle: "2026",
    font: "playfair",
    layout: "band",
    productId: "a4",
    orientation: "portrait",
    frame: "none",
    theme: themeFromPreset(PRESETS[0]),
    view: { center: [100, 5], zoom: 2.2, bearing: 0, refWidth: 600 },
    stops: [],
    stickers: [],
    stickerStyle: suggestedStyleFor(PRESETS[0].id),
  });
}


type Snapshot = Omit<Design, "view">;
const snap = ({ view: _v, ...rest }: Design): Snapshot => rest; // eslint-disable-line @typescript-eslint/no-unused-vars

interface EditorState {
  design: Design;
  region: RegionId;
  /** Id of this design in the signed-in user's account, once saved. */
  savedId: string | null;
  /** Changes since the last save to the account. */
  dirty: boolean;
  setSaved: (id: string | null) => void;
  past: Snapshot[];
  future: Snapshot[];
  lastCommit: { key: string; at: number };
  selectedSticker: string | null;
  /** Stop whose label is selected on the map. */
  selectedLabel: string | null;
  fitRequest: number; // bump to ask the map to frame all stops
  /** Tidy crowded stops and stickers once the map has finished framing (after a template or AI trip). */
  tidyPending: boolean;
  tidyNow: () => void;
  roadsLoading: number;

  set: (patch: Partial<Design>, key?: string) => void;
  setTheme: (patch: Partial<Design["theme"]>) => void;
  setColors: (patch: Partial<Design["theme"]["colors"]>) => void;
  setView: (view: Design["view"]) => void;
  addStop: (s: Pick<Stop, "name" | "lng" | "lat">) => void;
  addStops: (s: Pick<Stop, "name" | "lng" | "lat">[]) => void;
  /** Tap-to-add: drops a stop at once (without moving the map) and returns its id. */
  addStopAt: (lng: number, lat: number, name: string) => string;
  /** Set a stop's name without making an undo step (e.g. when the place lookup returns). */
  nameStopQuietly: (id: string, name: string) => void;
  updateStop: (id: string, patch: Partial<Stop>, key?: string) => void;
  removeStop: (id: string) => void;
  moveStop: (from: number, to: number) => void;
  addSticker: (s: Omit<Sticker, "id">) => void;
  updateSticker: (id: string, patch: Partial<Sticker>, key?: string) => void;
  removeSticker: (id: string) => void;
  /** A photo now kept on our side: swap its data for the link everywhere (also in undo), with no undo step of its own. */
  swapPhotoSrc: (from: string, to: string) => void;
  select: (id: string | null) => void;
  selectLabel: (stopId: string | null) => void;
  requestFit: () => void;
  undo: () => void;
  redo: () => void;
  reset: () => void;
  /** Open a design from the user's account. */
  loadSaved: (id: string, d: Design) => void;
  load: (d: Design) => void;
  /** Draw a ready-made or described trip. With keepLook, only the trip is swapped: the map's style stays. */
  applyTemplate: (t: TripTemplate, keepLook?: boolean) => void;
  setRegion: (r: RegionId) => void;
  /** Change the default sticker style; optionally restyle every sticker already placed. */
  setStickerStyle: (style: ArtStyleId, applyToAll: boolean) => void;
  /** Change the default style/palette for Mapsie Originals and apply it to those already placed. */
  setOriginals: (patch: Partial<Design["originals"]>) => void;
  ensureRoads: () => Promise<void>;
}

export const useEditor = create<EditorState>()(
  persist(
    (set, get) => {
      /** Apply a change and record it for undo. Rapid edits with the same key (e.g. a slider) merge into one step. */
      const commit = (fn: (d: Design) => Design, key = "edit", extra: Partial<EditorState> = {}) => {
        const s = get();
        const next = fn(s.design);
        const now = Date.now();
        const merge = key !== "edit" && s.lastCommit.key === key && now - s.lastCommit.at < 800;
        set({
          design: next,
          past: merge ? s.past : [...s.past.slice(-79), snap(s.design)],
          future: [],
          lastCommit: { key, at: now },
          dirty: true,
          ...extra,
        });
      };
      const afterStopsChange = () => setTimeout(() => get().ensureRoads(), 0);
      /** The stop (added by tapping the map) whose looked-up name becomes the map's title. */
      let titleFollows: string | null = null;

      return {
        design: newDesign(),
        region: "GB",
        past: [],
        future: [],
        lastCommit: { key: "", at: 0 },
        selectedSticker: null,
        selectedLabel: null,
        fitRequest: 0,
        tidyPending: false,
        tidyNow: () => {
          set({ tidyPending: false });
          commit((d) => ({ ...d, ...tidyDesign(d) }), "edit");
        },
        roadsLoading: 0,

        set: (patch, key) => commit((d) => ({ ...d, ...patch }), key),
        setTheme: (patch) => commit((d) => ({ ...d, theme: { ...d.theme, ...patch } })),
        setColors: (patch) =>
          commit((d) => ({ ...d, theme: { ...d.theme, presetId: "custom", colors: { ...d.theme.colors, ...patch } } }), "colors"),
        // Panning/zooming isn't an undo step.
        // Re-framing the map is a change worth saving, but the map also reports its view
        // on load and when the editor resizes; compare the framing independent of width.
        setView: (view) =>
          set((s) => {
            const a = s.design.view;
            const z = (v: Design["view"]) => v.zoom - Math.log2(v.refWidth || 1);
            const moved =
              Math.abs(a.center[0] - view.center[0]) > 1e-5 ||
              Math.abs(a.center[1] - view.center[1]) > 1e-5 ||
              Math.abs(z(a) - z(view)) > 1e-3 ||
              Math.abs(a.bearing - view.bearing) > 0.01;
            return { design: { ...s.design, view }, ...(moved ? { dirty: true } : {}) };
          }),

        addStop: (stop) => get().addStops([stop]),
        addStops: (list) => {
          commit(
            (d) => {
              // On an ad's example map, their first own place takes the example's trip off (see adExamples).
              const base = startOwnTrip(d, list, newDesign());
              const stops = [...base.stops];
              for (const st of list) {
                const prev = stops[stops.length - 1];
                stops.push({ ...st, id: nanoid(8), showLabel: true, arriveBy: prev ? guessMode(prev, st) : undefined });
              }
              return { ...base, stops };
            },
            "edit",
            { fitRequest: get().fitRequest + 1 },
          );
          afterStopsChange();
        },
        addStopAt: (lng, lat, name) => {
          const id = nanoid(8);
          commit((d) => {
            const base = startOwnTrip(d, [{ name, lng, lat }], newDesign());
            // A tapped place gets its real name a moment later: a title taken from it follows.
            if (base !== d && base.title === name) titleFollows = id;
            const prev = base.stops[base.stops.length - 1];
            const stop = { id, name, lng, lat, showLabel: true, arriveBy: prev ? guessMode(prev, { lng, lat }) : undefined };
            return { ...base, stops: [...base.stops, stop] };
          });
          afterStopsChange();
          return id;
        },
        nameStopQuietly: (id, name) => {
          const title = titleFollows === id;
          if (title) titleFollows = null;
          set((s) => ({ design: { ...s.design, ...(title ? { title: name } : {}), stops: s.design.stops.map((x) => (x.id === id ? { ...x, name } : x)) } }));
        },
        updateStop: (id, patch, key) => {
          commit((d) => ({ ...d, stops: d.stops.map((x) => (x.id === id ? { ...x, ...patch } : x)) }), key);
          if ("lng" in patch || "arriveBy" in patch) afterStopsChange();
        },
        removeStop: (id) => {
          commit((d) => ({ ...d, stops: d.stops.filter((x) => x.id !== id) }));
          afterStopsChange();
        },
        moveStop: (from, to) => {
          commit((d) => {
            const stops = [...d.stops];
            const [m] = stops.splice(from, 1);
            stops.splice(to, 0, m);
            return { ...d, stops };
          });
          afterStopsChange();
        },
        addSticker: (st) => {
          const id = nanoid(8);
          commit((d) => ({ ...d, stickers: [...d.stickers, { ...st, id }] }), "edit", { selectedSticker: id });
        },
        updateSticker: (id, patch, key) =>
          commit((d) => ({ ...d, stickers: d.stickers.map((x) => (x.id === id ? { ...x, ...patch } : x)) }), key),
        swapPhotoSrc: (from, to) => {
          const fix = <T extends Snapshot>(d: T): T => (d.stickers.some((x) => x.src === from) ? { ...d, stickers: d.stickers.map((x) => (x.src === from ? { ...x, src: to } : x)) } : d);
          const { design, past, future } = get();
          set({ design: fix(design), past: past.map(fix), future: future.map(fix) });
        },
        removeSticker: (id) =>
          commit((d) => ({ ...d, stickers: d.stickers.filter((x) => x.id !== id) }), "edit", {
            selectedSticker: get().selectedSticker === id ? null : get().selectedSticker,
          }),
        select: (id) => set(id ? { selectedSticker: id, selectedLabel: null } : { selectedSticker: null }),
        selectLabel: (stopId) => set(stopId ? { selectedLabel: stopId, selectedSticker: null } : { selectedLabel: null }),
        requestFit: () => set((s) => ({ fitRequest: s.fitRequest + 1 })),

        undo: () => {
          const { past, future, design } = get();
          const prev = past[past.length - 1];
          if (!prev) return;
          set({ design: { ...prev, view: design.view }, past: past.slice(0, -1), future: [snap(design), ...future], lastCommit: { key: "", at: 0 }, dirty: true });
        },
        redo: () => {
          const { past, future, design } = get();
          const next = future[0];
          if (!next) return;
          set({ design: { ...next, view: design.view }, past: [...past, snap(design)], future: future.slice(1), lastCommit: { key: "", at: 0 }, dirty: true });
        },

        reset: () => commit(() => newDesign(), "edit", { selectedSticker: null, savedId: null }),
        savedId: null,
        dirty: true,
        setSaved: (id) => set({ savedId: id, dirty: false }),
        loadSaved: (id, d) => {
          set({ design: normalizeDesign(d), past: [], future: [], selectedSticker: null, fitRequest: 0, savedId: id, dirty: false, lastCommit: { key: "", at: 0 } });
        },
        load: (d) => {
          commit(() => normalizeDesign({ ...d, id: nanoid(10) }), "edit", { selectedSticker: null, fitRequest: 0, savedId: null });
        },
        applyTemplate: (t, keepLook) => {
          const preset = PRESETS.find((p) => p.id === t.preset) ?? PRESETS[0];
          const stops = templateStops(t).map((s) => ({ ...s, id: nanoid(8) }));
          // Spread the template's stickers along the trip, alternating sides of the route.
          const lngs = stops.map((s) => s.lng);
          const lats = stops.map((s) => s.lat);
          // (Use the trip's real size, so stickers stay on the poster for compact trips too.)
          const span = Math.max(Math.max(...lngs) - Math.min(...lngs), Math.max(...lats) - Math.min(...lats), 0.05);
          const art = suggestedStyleFor(preset.id);
          // Each sticker sits beside its stop on the side facing the middle of the trip,
          // so stops on the edge of the map don't push stickers off the poster.
          const midLng = (Math.max(...lngs) + Math.min(...lngs)) / 2;
          const stickers: Sticker[] = t.stickers.map((name, i) => {
            const at = stops[Math.round((i / Math.max(1, t.stickers.length - 1)) * (stops.length - 1))];
            const side = at.lng === midLng ? (i % 2 ? 1 : -1) : Math.sign(midLng - at.lng);
            return { id: nanoid(8), kind: "original", name, origStyle: "papercut", palette: "auto", src: "", lng: at.lng + side * span * 0.16, lat: at.lat + span * 0.05, size: 14, rotation: side * 5 };
          });
          commit(
            (d) => {
              // A trip that replaces an ad's example without keeping its look starts from a plain map,
              // not from the example's title font, pins and shading.
              const f = newDesign();
              const base: Design =
                !keepLook && exampleOf(d) ? { ...d, font: f.font, layout: f.layout, text: f.text, route: f.route, markers: f.markers, visited: f.visited, originals: f.originals } : d;
              return { ...base, title: t.title, subtitle: t.subtitle, stops, stickers, ...(keepLook ? {} : { theme: themeFromPreset(preset), stickerStyle: art }) };
            },
            "edit",
            { fitRequest: get().fitRequest + 1, selectedSticker: null, tidyPending: true },
          );
          afterStopsChange();
        },
        setRegion: (region) => set({ region }),
        setOriginals: (patch) =>
          commit((d) => {
            const originals = { ...d.originals, ...patch };
            return {
              ...d,
              originals,
              stickers: d.stickers.map((x) => (x.kind === "original" ? { ...x, origStyle: originals.style, palette: originals.palette } : x)),
            };
          }),
        setStickerStyle: (style, applyToAll) =>
          commit((d) => ({
            ...d,
            stickerStyle: style,
            stickers: applyToAll
              ? d.stickers.map((x) => (x.kind === "sticker" && x.name ? { ...x, art: style, src: stickerSrc(x.name, style) } : x))
              : d.stickers,
          })),

        /** Fetch road geometry for any road leg (car, bus, tuk-tuk, moped) that doesn't have it yet. */
        ensureRoads: async () => {
          const stops = get().design.stops;
          const needs = (i: number) =>
            i > 0 && followsRoads(stops[i].arriveBy) && stops[i].pathFor !== legKey(stops[i - 1], stops[i]);
          // Group consecutive drives into runs: each run is one request.
          const runs: number[][] = [];
          for (let i = 1; i < stops.length; i++) {
            if (!needs(i)) continue;
            const last = runs[runs.length - 1];
            if (last && last[last.length - 1] === i - 1) last.push(i);
            else runs.push([i]);
          }
          if (!runs.length) return;
          const total = runs.reduce((n, r) => n + r.length, 0);
          set((s) => ({ roadsLoading: s.roadsLoading + total }));
          await Promise.all(
            runs.map(async (run) => {
              const pts = [stops[run[0] - 1], ...run.map((i) => stops[i])];
              const paths = await fetchRoads(pts);
              set((s) => ({
                roadsLoading: s.roadsLoading - run.length,
                // Write straight into the design (not an undo step) if the leg hasn't changed meanwhile.
                design: {
                  ...s.design,
                  stops: s.design.stops.map((x, i, arr) => {
                    const k = run.findIndex((idx) => stops[idx].id === x.id);
                    if (k < 0 || !arr[i - 1]) return x;
                    const key = legKey(pts[k], pts[k + 1]);
                    const path = paths[k];
                    return legKey(arr[i - 1], x) === key && path !== undefined ? { ...x, path: path ?? undefined, pathFor: key } : x;
                  }),
                },
              }));
            }),
          );
        },
      };
    },
    {
      name: "mapsie-design",
      version: 2,
      partialize: (s) => ({ design: s.design, region: s.region, savedId: s.savedId }),
      migrate: (persisted) => {
        const p = persisted as { design?: Design; region?: RegionId };
        return { ...p, design: p.design ? normalizeDesign(p.design) : newDesign(), region: p.region ?? guessRegion() };
      },
      onRehydrateStorage: () => (state) => {
        if (state) state.design = normalizeDesign(state.design);
      },
    },
  ),
);
