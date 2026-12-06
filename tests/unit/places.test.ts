import { describe, expect, it } from "vitest";
import { photonPlaces } from "../../src/lib/server/geocode";

const f = (name: string, key: string, lat: number, lng: number, extra: Record<string, string> = {}) => ({
  properties: { name, osm_key: key, state: "England", country: "United Kingdom", ...extra },
  geometry: { coordinates: [lng, lat] as [number, number] },
});

describe("place search results", () => {
  it("put a town at its centre, not the middle of its council boundary", () => {
    const r = photonPlaces([
      f("Manchester", "boundary", 53.4425, -2.2325),
      f("Manchester", "place", 53.4795, -2.2451, { city: "Manchester" }),
      f("Manchester", "place", 42.9956, -71.4548, { state: "New Hampshire", country: "United States" }),
    ]);
    expect(r).toEqual([
      { name: "Manchester", detail: "England, United Kingdom", lng: -2.2451, lat: 53.4795 },
      { name: "Manchester", detail: "New Hampshire, United States", lng: -71.4548, lat: 42.9956 },
    ]);
  });

  it("keep the first point when the town itself comes first, or there's only a boundary", () => {
    expect(photonPlaces([f("Leeds", "place", 53.7974, -1.5438), f("Leeds", "boundary", 53.8224, -1.5074)])[0]).toMatchObject({ lat: 53.7974, lng: -1.5438 });
    expect(photonPlaces([f("Cornwall", "boundary", 50.4, -4.9)])).toEqual([{ name: "Cornwall", detail: "England, United Kingdom", lng: -4.9, lat: 50.4 }]);
  });
});
