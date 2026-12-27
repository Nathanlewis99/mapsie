import type { DateFormat } from "./dates";
import type { ArtStyleId } from "./stickers";
import type { OriginalStyle } from "./originals";

// The whole poster is described by one JSON "design". The editor and the
// print renderer both draw from it, so what you see is what gets printed.

export type LngLat = [number, number];

export type TravelMode = "plane" | "car" | "bus" | "train" | "boat" | "walk" | "tuktuk" | "moped";

export interface Stop {
  id: string;
  name: string;
  lng: number;
  lat: number;
  showLabel: boolean;
  /** Old designs: dates typed as free text, e.g. "12–18 March" (shown as typed until dates are picked). */
  date?: string;
  /** Arrival and leaving dates, YYYY-MM-DD; written on the map in the design's date format. */
  from?: string;
  to?: string;
  // How they travelled TO this stop (ignored for the first stop).
  arriveBy?: TravelMode;
  /** The vehicle sticker drawn on the leg TO this stop, e.g. "steam-train" (default: the mode's own). */
  vehicle?: string;
  /** Size of that leg's icon (1 = standard), and whether it's hidden. */
  iconScale?: number;
  hideIcon?: boolean;
  // Road geometry for car/bus legs, fetched once and stored so prints never re-fetch.
  path?: LngLat[];
  pathFor?: string; // which leg the path was fetched for, so moved stops refetch
  /** Where the label sits relative to its default spot, in % of poster width. */
  labelOffset?: [number, number];
  /** Size of this stop's label relative to the design's label size. */
  labelScale?: number;
  /** Size of this stop's marker relative to the design's marker size. */
  markerScale?: number;
  /** With the "sticker" marker style: the sticker drawn for this stop. */
  marker?: { kind: "sticker" | "original"; name: string; art?: ArtStyleId; origStyle?: OriginalStyle; palette?: string };
}

export interface Sticker {
  id: string;
  kind: "sticker" | "photo" | "text" | "original";
  src: string; // a data: URL for photos; for stickers, derived from name + art
  name?: string; // sticker artwork name, e.g. "crocodile"
  art?: ArtStyleId; // sticker art style
  origStyle?: OriginalStyle; // Mapsie Originals: papercut or line
  palette?: string; // Mapsie Originals: palette name, or "auto" to follow the map style
  lng: number;
  lat: number;
  size: number; // % of poster width (for text: font size)
  rotation: number; // degrees
  text?: string;
  font?: FontId;
  color?: string;
  /** Text only: bend the text along an arc, -100 (a "smile") to 100 (an arch). 0 = straight. */
  curve?: number;
  /** Text only: the effect around the letters (default "glow", the original white halo). */
  effect?: TextEffect;
  effectColor?: string;
  effectSize?: number; // 0.25–3, 1 = normal
  /** Photos only: height / width of the uploaded picture. */
  photoAspect?: number;
  photoShape?: import("./photoStyle").PhotoShape;
  photoBorder?: import("./photoStyle").PhotoBorder;
  photoBorderColor?: string;
  photoFilter?: import("./photoStyle").PhotoFilter;
}

export interface ThemeColors {
  land: string;
  water: string;
  park: string;
  roads: string;
  borders: string;
  labels: string;
  accent: string; // route, stop markers
  paper: string; // poster background / title band
  ink: string; // title text
}

export interface Theme {
  presetId: string;
  colors: ThemeColors;
  labels: boolean;
  /** With labels on: only country and sea names, no cities or towns (so they don't clash with the trip's own labels). */
  countriesOnly?: boolean;
  relief: boolean; // hillshade terrain (land only)
  /** Sea depth as fine contour lines with a gentle deep-water tint. Defaults to on with relief. */
  seaDepth?: boolean;
  texture: boolean; // paper grain overlay
  hypso: boolean; // colour land by height (green lowlands to snowy peaks)
  physical: boolean; // classic atlas shaded-relief base
  /** Victorian Ordnance Survey look: hatched buildings, stippled parks, cased roads, land contours, serif labels. */
  engraved?: boolean;
  /** A vintage cartographic look (engraved, touring, antique, poster, watercolour). */
  look?: "engraved" | "touring" | "antique" | "poster" | "watercolour";
  details: MapDetails;
}

/** Cartographic extras that can be switched on and off. */
export interface MapDetails {
  grid: boolean; // lines of latitude and longitude
  tropics: boolean; // equator, tropics and polar circles
  currents: boolean; // major ocean currents
  lanes: boolean; // shipping lanes
  /** Fine lines following the coast out to sea (on by default for the Antique style). */
  waterlines?: boolean;
  /** An atlas border round the map: fine rules with a chequered band of alternating ink. */
  neatline?: boolean;
  compass: boolean; // compass rose
  compassStyle?: CompassStyle;
  compassCorner?: "br" | "bl" | "tr" | "tl";
  /** Where it was dragged to: its centre, as a share of the map's width and height. Overrides the corner. */
  compassAt?: [number, number];
  /** A small overview map of the whole country (or countries) with the route on it. */
  inset?: boolean;
  insetCorner?: "br" | "bl" | "tr" | "tl";
  /** Width of the overview, as a share of the map's shorter side. */
  insetSize?: number;
  /** Overview extras: country names; state/province lines and their names. */
  insetLabels?: boolean;
  insetRegions?: boolean;
  /** The overview's own look: one of the map styles (unset: the same as the main map). */
  insetStyle?: string;
  /** The overview's own colours, over its style. */
  insetColors?: { land?: string; water?: string; borders?: string };
}

export type CompassStyle = "classic" | "nautical" | "minimal" | "vintage";

export const NO_DETAILS: MapDetails = { grid: false, tropics: false, currents: false, lanes: false, compass: false };

export type RouteStyle = "auto" | "solid" | "dashed" | "dotted";
export type MarkerStyle = "number" | "dot" | "pin" | "heart" | "sticker";
export type Layout = "band" | "border" | "overlay" | "none";
export type Orientation = "portrait" | "landscape";
export type FrameId = "none" | "black" | "white" | "oak" | "brown" | "darkgrey" | "lightgrey" | "gold" | "silver";
export type PaperId = "ema" | "hpr" | "hge" | "lpp";
export type MountId = "none" | "white" | "offwhite" | "black";
export type GlazeId = "perspex" | "glass" | "motheye";

export interface Design {
  id: string;
  title: string;
  subtitle: string;
  font: FontId;
  layout: Layout;
  productId: string;
  orientation: Orientation;
  /** A printed poster (default) or a digital file to download. */
  format?: "print" | "digital";
  frame: FrameId;
  paper: PaperId; // unframed prints only; framed prints use the frame's standard paper
  mount: MountId; // framed only
  glaze: GlazeId; // framed only
  theme: Theme;
  // refWidth = poster width in CSS px when the view was saved. The print
  // renderer lays the poster out at this width and just raises the pixel
  // density, so the framing and label sizes match the editor exactly.
  view: { center: LngLat; zoom: number; bearing: number; refWidth: number };
  stops: Stop[];
  route: { show: boolean; style: RouteStyle; curved: boolean; width: number; modeIcons: boolean; /** Art style of the transport icons. */ iconArt?: ArtStyleId; /** Size of all the transport icons (1 = standard). */ iconSize?: number };
  markers: { style: MarkerStyle; showDates: boolean; size: number; labelSize: number; /** How dates are written (default "short": 3–9 Mar). */ dateFormat?: DateFormat };
  visited: { show: boolean; opacity: number; /** Each country its own colour (default) rather than all in the route colour. */ multi?: boolean; /** The highlight's own colour (unset: the route colour). */ color?: string };
  stickers: Sticker[];
  text: TextStyle;
  stickerStyle: ArtStyleId; // default style for new stickers
  originals: { style: OriginalStyle; palette: string }; // defaults for new Mapsie Originals
  /** Started from a partner's link (mapsie.shop/with/<partner>): they're credited if it's ordered. */
  partnerRef?: string;
}

export type TextCase = "none" | "upper" | "lower";

/** How the title and subtitle look. `font` on the design is the title font. */
export interface TextStyle {
  titleSize: number; // multiplier, 1 = default
  titleCase: TextCase;
  titleSpacing: number; // letter spacing, % of poster width
  titleItalic: boolean;
  subtitleFont: FontId;
  subtitleSize: number;
  subtitleCase: TextCase;
  subtitleSpacing: number;
  subtitleItalic: boolean;
  showRoute: boolean; // the "A · B · C" line under the subtitle
  /** Size of that list of stops (1 = standard). */
  routeSize?: number;
  labelFont: FontId | "title"; // place names on the map; "title" follows the title font
  labelCase: TextCase;
  labelItalic: boolean;
  align: "center" | "left" | "right";
  /** An ornamental frame round the title, as on old maps. */
  cartouche?: "none" | "plaque" | "scroll" | "oval";
  titleOffset?: [number, number]; // dragged position, % of poster width
  /** Framed border: width of the paper border round the map (1 = standard). */
  borderSize?: number;
  /** Height of the title area below the map (1 = standard); never smaller than the text needs. */
  bandSize?: number;
  /** Full bleed: where the title box sits over the map (left/right follow `align`). */
  overlayPos?: "top" | "middle" | "bottom";
  subtitleOffset?: [number, number];
}

export const DEFAULT_TEXT: TextStyle = {
  titleSize: 1,
  titleCase: "none",
  titleSpacing: 0,
  titleItalic: false,
  subtitleFont: "montserrat",
  subtitleSize: 1,
  subtitleCase: "upper",
  subtitleSpacing: 0.5,
  subtitleItalic: false,
  showRoute: true,
  labelFont: "title",
  labelCase: "none",
  labelItalic: false,
  align: "center",
};

export type TextEffect = "none" | "glow" | "outline" | "shadow" | "neon" | "label";

export type FontId = "playfair" | "caveat" | "montserrat" | "pacifico" | "bebas" | "cormorant" | "josefin" | "abril" | "courier" | "vibes" | "marker" | "amatic" | "indie" | "patrick" | "kalam" | "dancing" | "satisfy" | "lobster" | "righteous" | "fredoka" | "elite" | "rocksalt" | "rye" | "fell" | "fraktur";

/** Fill in fields added after a design was first saved. */
export function normalizeDesign(d: Partial<Design> & Pick<Design, "id">): Design {
  const x = d as Design;
  const r = (x.route ?? {}) as Partial<Design["route"]>;
  const m = (x.markers ?? {}) as Partial<Design["markers"]>;
  const v = (x.visited ?? {}) as Partial<Design["visited"]>;
  return {
    ...x,
    frame: x.frame ?? "none",
    paper: x.paper ?? "ema",
    // Options Prodigi doesn't sell at A sizes fall back to the nearest one it does.
    mount: x.mount && x.mount !== "none" ? "white" : "none",
    glaze: "perspex",
    theme: x.theme && { ...x.theme, hypso: x.theme.hypso ?? false, physical: x.theme.physical ?? false, details: { ...NO_DETAILS, ...(x.theme.details ?? {}) } },
    route: { show: r.show ?? true, style: r.style ?? "auto", curved: r.curved ?? true, width: r.width ?? 0.45, modeIcons: r.modeIcons ?? true, iconArt: r.iconArt ?? "cartoon", ...(r.iconSize ? { iconSize: r.iconSize } : {}) },
    markers: { style: m.style ?? "number", showDates: m.showDates ?? false, size: m.size ?? 1, labelSize: m.labelSize ?? 1, ...(m.dateFormat ? { dateFormat: m.dateFormat } : {}) },
    visited: { show: v.show ?? false, opacity: v.opacity ?? 0.35, ...(v.multi !== undefined ? { multi: v.multi } : {}), ...(typeof v.color === "string" ? { color: v.color } : {}) },
    text: { ...DEFAULT_TEXT, ...(x.text ?? {}) },
    stickerStyle: x.stickerStyle ?? "cartoon",
    originals: x.originals ?? { style: "papercut", palette: "auto" },
    // Older designs only stored a path; recover the artwork name from it.
    stickers: (x.stickers ?? []).map((st) =>
      st.kind === "sticker" && !st.name ? { ...st, name: /\/([a-z0-9-]+)\.svg$/.exec(st.src)?.[1], art: st.art ?? "cartoon" } : st,
    ),
    stops: x.stops ?? [],
  };
}
