import type { Design } from "./types";

/**
 * Ads that land on /create open on the finished map the ad showed (public/examples/designs/<id>.json)
 * instead of an empty one. Also /create?example=<id>.
 *
 * The map stays "the example" until its stops change. Until then it isn't the visitor's map: it isn't
 * saved as theirs, and the first place they add swaps the example's trip out and keeps its look.
 */
export const AD_EXAMPLES: Record<string, string> = {
  "vintage-heritage": "heritage-edinburgh",
  "vintage-antique": "antique-grand-tour",
  "vintage-video": "antique-grand-tour",
  "describe-your-trip": "southeast-asia",
  "describe-your-trip-video": "southeast-asia",
};

export interface AdExample {
  /** One place (the ad says "your city") or a journey. */
  kind: "city" | "trip";
  /** What the example shows, for "This is …". */
  shows: string;
  title: string;
  subtitle: string;
  /** Stop names in order. In the files their ids are s0, s1, … which no stop a visitor adds can have. */
  stops: string[];
  /** Ids of the stickers that belong to the example's own trip. */
  stickers: string[];
  /** The ad was about this look: keep it when they describe a trip instead of adding places. */
  keepStyle: boolean;
}

/** What we need to recognise each example again and to swap it out. Checked against the files in tests. */
export const EXAMPLES: Record<string, AdExample> = {
  "heritage-edinburgh": {
    kind: "city",
    shows: "Edinburgh",
    title: "Edinburgh",
    subtitle: "The Royal Mile · Old Town",
    stops: ["Edinburgh Castle", "St Giles' Cathedral", "Canongate Kirk"],
    stickers: ["e1", "e2"],
    keepStyle: true,
  },
  "antique-grand-tour": {
    kind: "trip",
    shows: "the Grand Tour",
    title: "The Grand Tour",
    subtitle: "London · Paris · Venice · Rome · Athens",
    stops: ["London", "Paris", "Venice", "Florence", "Rome", "Athens"],
    stickers: ["a1", "a2", "a3", "a4", "a5"],
    keepStyle: true,
  },
  "southeast-asia": {
    kind: "trip",
    shows: "a trip around South East Asia",
    title: "Backpacking South East Asia",
    subtitle: "Three months · five countries · one backpack",
    stops: ["Bangkok", "Chiang Mai", "Luang Prabang", "Hanoi", "Ha Long Bay", "Hoi An", "Ho Chi Minh City", "Siem Reap", "Koh Phangan"],
    stickers: ["a1", "a2", "a3", "a4", "a5", "a6", "t1"],
    keepStyle: false,
  },
};

/** The example an ad link asks for, if any. */
export function adExample(params: URLSearchParams): string | null {
  const e = params.get("example");
  if (e && e in EXAMPLES) return e;
  const id = AD_EXAMPLES[params.get("utm_content") ?? ""];
  return id && id in EXAMPLES ? id : null;
}

/** The example this design still is (the same stops, in the same order), or null once the trip has changed. */
export function exampleOf(d: Pick<Design, "stops"> | null | undefined): string | null {
  const stops = d?.stops;
  if (!stops?.length) return null;
  for (const id in EXAMPLES) {
    const names = EXAMPLES[id].stops;
    if (names.length === stops.length && stops.every((s, i) => s.id === `s${i}` && s.name === names[i])) return id;
  }
  return null;
}

/** "53.48° N · 2.24° W": the line under a town's name on its own map. */
export function coordsLine(lng: number, lat: number): string {
  const part = (v: number, pos: string, neg: string) => `${Math.abs(v).toFixed(2)}° ${v < 0 ? neg : pos}`;
  return `${part(lat, "N", "S")} · ${part(lng, "E", "W")}`;
}

/**
 * Their first own place on an untouched example: the example's stops and stickers go, and its look stays.
 * A single place on the city example becomes the map's title, as the ad promised ("your city").
 * Anything they've already changed (the title, stickers they added) is kept.
 */
export function startOwnTrip(d: Design, places: { name: string; lng: number; lat: number }[], blank: Pick<Design, "title" | "subtitle">): Design {
  const id = exampleOf(d);
  if (!id || !places.length) return d;
  const ex = EXAMPLES[id];
  const town = ex.kind === "city" && places.length === 1 ? places[0] : null;
  return {
    ...d,
    stops: [],
    stickers: d.stickers.filter((x) => !ex.stickers.includes(x.id)),
    title: d.title === ex.title ? (town ? town.name : blank.title) : d.title,
    subtitle: d.subtitle === ex.subtitle ? (town ? coordsLine(town.lng, town.lat) : blank.subtitle) : d.subtitle,
  };
}
