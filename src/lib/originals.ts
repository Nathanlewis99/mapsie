import { rank } from "./search";
import catalogue from "./originals.json";
import paintedIds from "./painted.json";

/** Concepts that have the realistic painted version (made by design/painted/generate.py). */
export const PAINTED = new Set<string>(paintedIds as string[]);

// Mapsie Originals: our own activity artwork, drawn in design/activity-art and
// exported here by `python3 design/activity-art/build.py --export`.
// Each concept comes in two styles and several palettes:
//   /stickers/originals/<id>/papercut-<palette>.svg
//   /stickers/originals/<id>/line-<colourway>.svg

import type { FxLayer } from "./emojiFx";

export type OriginalStyle = "papercut" | "line" | "painted" | "engraved" | "handcoloured" | "watercolour" | "retro" | "diecut" | "gold" | "neon";

/** Styles made once into their own files (scripts/build/originals-styles.py, originals-watercolour.mjs): one look each, no palettes. */
export const FIXED_STYLES: OriginalStyle[] = ["watercolour", "retro", "diecut", "gold", "neon"];
export const STYLE_LABELS: Record<OriginalStyle, string> = {
  papercut: "Papercut",
  line: "Line",
  watercolour: "Watercolour",
  retro: "Retro print",
  diecut: "Die-cut sticker",
  gold: "Gold foil",
  neon: "Neon",
  engraved: "Engraved",
  handcoloured: "Hand-coloured",
  painted: "Painted",
};
/** The styles offered for a sticker, in picker order. */
export const stylesFor = (id?: string): OriginalStyle[] => [
  "papercut", "line", "watercolour", "retro", "diecut", "gold", "neon", "engraved", "handcoloured",
  ...(!id || PAINTED.has(id) ? (["painted"] as OriginalStyle[]) : []),
];

/** Vintage versions are the line or papercut art with an engraving finish (see StickerFilters). */
/**
 * Print only: the vintage styles are applied live to the vector art (with VINTAGE_COLOURS) so they're
 * sharp at print resolution. Screens use the finished images from originalSrc and need no filter.
 */
export const originalFinish = (style: OriginalStyle | undefined): "engraved" | "handcoloured" | null =>
  style === "engraved" || style === "handcoloured" ? style : null;
/** The colours the vintage styles are made in: Victorian sepia ink on cream (the Heritage map). */
export const VINTAGE_COLOURS = { land: "#f2e8d0", water: "#d8ccad", park: "#ebe0c4", roads: "#f7efdc", borders: "#5b4630", labels: "#3a2a19", accent: "#c08b2c", paper: "#efe4c9", ink: "#3a2a19" };
/**
 * Print: a vintage sticker as an SVG, drawn in a fixed 512-unit frame (with the same margin as the
 * screen images) and scaled to the print size. Drawing the filter large keeps the engraving's hatch
 * lines; applied straight to a small image they're finer than a pixel and vanish.
 */
export function vintageSvg(id: string, style: OriginalStyle, filterRef: string, px: number, palette = "natural"): string | null {
  const src = vintageSource(id, style, palette);
  if (!src) return null;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-20 -20 552 552" width="${px}" height="${px}" style="display:block;overflow:visible"><image href="${src}" width="512" height="512" filter="url(#${filterRef})"/></svg>`;
}
/** Print: the vector art a vintage style is drawn from (engraved: the line drawing; hand-coloured: natural papercut). */
export function vintageSource(id: string, style: OriginalStyle, palette = "natural"): string | null {
  if (style === "engraved") return originalSrc(id, "line", "classic");
  if (style === "handcoloured") return originalSrc(id, "papercut", palette);
  return null;
}

/**
 * Screens: Hand-coloured as layers, so it's sharp and follows the chosen colourway: cream paper in the
 * sticker's shape, the papercut art in that colourway faded into it, and the pen work (a mask made by
 * scripts/build/originals-vintage.tsx) in sepia ink on top. Other styles: null (a single image).
 */
export function originalLayers(id: string, style: OriginalStyle | undefined, palette: string): FxLayer[] | null {
  if (style !== "handcoloured") return null;
  const art = originalSrc(id, "papercut", palette);
  return [
    { src: art, color: VINTAGE_COLOURS.paper, margin: false },
    { src: art, margin: false, opacity: "0.72" },
    { src: `/stickers/originals/${id}/handcoloured-pen.webp`, color: VINTAGE_COLOURS.ink, margin: false, opacity: "0.85" },
  ];
}

export interface OriginalDef {
  id: string;
  activity: string;
  title: string; // the concept, e.g. "Safari jeep"
  label: string; // the activity, e.g. "Safari"
  category: string;
  keywords?: string; // e.g. the region for animals: "Africa wildlife animal"
  lat?: number; // landmarks: where it is
  lng?: number;
  group?: string; // landmarks: europe | asia | americas | africa_oceania
  tags?: string; // extra search words, e.g. "snake", "spider"
  papercut: string[];
  line: string[];
}

export const ORIGINALS = catalogue as OriginalDef[];
export const ORIGINAL_CATEGORIES = [...new Set(ORIGINALS.map((o) => o.category))];

export const PALETTE_NAMES: Record<OriginalStyle, Record<string, string>> = {
  painted: {},
  engraved: {},
  watercolour: {},
  retro: {},
  diecut: {},
  gold: {},
  neon: {},
  handcoloured: { natural: "Natural", golden: "Golden hour", coastal: "Coastal", meadow: "Meadow", blush: "Blush", dusk: "Dusk" },
  papercut: { natural: "Natural", golden: "Golden hour", coastal: "Coastal", meadow: "Meadow", blush: "Blush", dusk: "Dusk" },
  line: { classic: "Classic", forest: "Forest", ocean: "Ocean", night: "Night" },
};

/** Swatch colours for the palette picker. */
export const PALETTE_SWATCH: Record<string, [string, string, string]> = {
  natural: ["#CFE8F7", "#7FAE6E", "#C79A72"], // daytime, as close to the real thing as we can
  golden: ["#FDE7C8", "#F6A96B", "#3E7CB1"],
  coastal: ["#E6F6F7", "#5FBCC6", "#FF7A5C"],
  meadow: ["#EEF6E4", "#8CC084", "#E76F51"],
  blush: ["#FDE2E4", "#E5989B", "#6D9DC5"],
  dusk: ["#1F2A44", "#4F5D8A", "#F2C14E"],
  classic: ["#FFFFFF", "#1D2D44", "#E4572E"],
  forest: ["#FFFDF6", "#2D3A2E", "#E9A23B"],
  ocean: ["#FFFFFF", "#12354A", "#2BB3A6"],
  night: ["#1F2A44", "#F3E9D2", "#F2C14E"],
};

/** Which Originals palette suits each map style. */
const MATCH: Record<string, Record<"papercut" | "line", string>> = {
  vintage: { papercut: "golden", line: "classic" },
  heritage: { papercut: "golden", line: "classic" },
  antique: { papercut: "golden", line: "classic" },
  touring: { papercut: "meadow", line: "forest" },
  poster: { papercut: "coastal", line: "ocean" },
  watercolour: { papercut: "blush", line: "classic" },
  minimal: { papercut: "coastal", line: "classic" },
  topo: { papercut: "meadow", line: "forest" },
  tropical: { papercut: "coastal", line: "ocean" },
  midnight: { papercut: "dusk", line: "night" },
  blush: { papercut: "blush", line: "classic" },
  terrain: { papercut: "meadow", line: "forest" },
  atlas: { papercut: "golden", line: "classic" },
  nautical: { papercut: "coastal", line: "ocean" },
  explorer: { papercut: "golden", line: "forest" },
  blueprint: { papercut: "dusk", line: "night" },
  ink: { papercut: "coastal", line: "classic" },
};

export const matchedPalette = (presetId: string, style: OriginalStyle): string =>
  style === "painted"
    ? "natural"
    : style === "engraved"
      ? "classic"
      : style === "handcoloured"
        ? matchedPalette(presetId, "papercut")
        : (MATCH[presetId]?.[style as "papercut" | "line"] ?? (style === "papercut" ? "golden" : "classic"));

/** "auto" follows the map style. */
export const resolvePalette = (palette: string, presetId: string, style: OriginalStyle) => (palette === "auto" ? matchedPalette(presetId, style) : palette);

export const getOriginal = (id: string) => ORIGINALS.find((o) => o.id === id);

/** File for a concept; if the palette isn't available for it (it would clash), use the nearest one that is. */
export function originalSrc(id: string, style: OriginalStyle, palette: string): string {
  // Engraved: a finished image for screens (made by scripts/build/originals-vintage.tsx).
  if (style === "engraved") return `/stickers/originals/${id}/engraved.webp`;
  // Hand-coloured is drawn from the papercut art in its colourway (see originalLayers); this is its base.
  if (style === "handcoloured") return originalSrc(id, "papercut", palette);
  if (style === "watercolour") return `/stickers/originals/${id}/watercolour.webp`;
  if (FIXED_STYLES.includes(style)) return `/stickers/originals/${id}/${style}.svg`;
  if (style === "painted") {
    // Painted art is one natural-colour version; concepts not painted yet use papercut.
    if (PAINTED.has(id)) return `/stickers/originals/${id}/painted.webp`;
    return originalSrc(id, "papercut", "golden");
  }
  const def = getOriginal(id);
  const have = def ? def[style as "papercut" | "line"] : [];
  const fallbackOrder = style === "papercut" ? ["golden", "coastal", "meadow", "blush", "dusk"] : ["classic", "forest", "ocean", "night"];
  const dark = palette === "dusk" || palette === "night";
  const pick = have.includes(palette)
    ? palette
    : // keep dark with dark, light with light
      fallbackOrder.find((p) => have.includes(p) && (p === "dusk" || p === "night") === dark) ?? have[0] ?? palette;
  // ?v: papercut art changed (shadows as shapes, sharp on iPhones); browsers keep stickers a week.
  return `/stickers/originals/${id}/${style}-${pick}.svg${style === "papercut" ? "?v=2" : ""}`;
}

/** Concepts matching a search, most relevant first (see lib/search.ts). */
export function searchOriginals(q: string): OriginalDef[] {
  if (!q.trim()) return ORIGINALS;
  return rank(ORIGINALS, q, (o) => ({
    name: o.title,
    tags: `${o.label} ${o.tags ?? ""}`,
    extra: `${o.category} ${o.keywords ?? ""} ${o.activity.replace(/-/g, " ")}`,
  }));
}

export const LANDMARK_REGIONS: Record<string, string> = {
  europe: "Europe",
  asia: "Asia & the Middle East",
  americas: "The Americas",
  africa_oceania: "Africa & Oceania",
};

/** Landmarks within `km` of any of these points, nearest first. */
export function landmarksNear(points: { lng: number; lat: number }[], km = 200): OriginalDef[] {
  const R = 6371, rad = Math.PI / 180;
  const dist = (a: { lng: number; lat: number }, b: { lng: number; lat: number }) => {
    const h = Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lng - a.lng) * rad) / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
  };
  return ORIGINALS.filter((o) => o.lat !== undefined && o.lng !== undefined)
    .map((o) => ({ o, d: Math.min(...points.map((p) => dist(p, { lng: o.lng!, lat: o.lat! }))) }))
    .filter((x) => x.d <= km)
    .sort((a, b) => a.d - b.d)
    .map((x) => x.o);
}
