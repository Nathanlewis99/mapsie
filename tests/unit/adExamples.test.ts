import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { AD_EXAMPLES, EXAMPLES, adExample, coordsLine, exampleOf, startOwnTrip } from "../../src/lib/adExamples";
import { normalizeDesign, type Design } from "../../src/lib/types";

const file = (id: string) => normalizeDesign(JSON.parse(readFileSync(path.join(__dirname, "../../public/examples/designs", `${id}.json`), "utf8")) as Design);
const blank = { title: "Our Big Adventure", subtitle: "2026" };
const place = { name: "Manchester", lng: -2.2426, lat: 53.4808 };

describe("ad example maps", () => {
  it("match the files they describe", () => {
    for (const [id, ex] of Object.entries(EXAMPLES)) {
      const d = file(id);
      expect(d.stops.map((s) => s.name)).toEqual(ex.stops);
      expect(d.stops.map((s) => s.id)).toEqual(ex.stops.map((_, i) => `s${i}`));
      expect(d.stickers.map((s) => s.id)).toEqual(ex.stickers);
      expect([d.title, d.subtitle]).toEqual([ex.title, ex.subtitle]);
      expect(exampleOf(d)).toBe(id);
    }
  });

  it("every ad's example exists", () => {
    for (const id of Object.values(AD_EXAMPLES)) expect(EXAMPLES[id]).toBeTruthy();
    expect(adExample(new URLSearchParams("utm_content=vintage-heritage"))).toBe("heritage-edinburgh");
    expect(adExample(new URLSearchParams("example=southeast-asia&utm_content=vintage-heritage"))).toBe("southeast-asia");
    expect(adExample(new URLSearchParams("example=nope"))).toBeNull();
    expect(adExample(new URLSearchParams("utm_content=something-else"))).toBeNull();
  });

  it("stop being the example once the trip changes", () => {
    const d = file("antique-grand-tour");
    expect(exampleOf({ stops: d.stops.slice(1) })).toBeNull(); // a stop removed
    expect(exampleOf({ stops: [...d.stops].reverse() })).toBeNull(); // reordered
    expect(exampleOf({ stops: d.stops.map((s, i) => (i ? s : { ...s, name: "Dover" })) })).toBeNull(); // renamed
    expect(exampleOf({ stops: [] })).toBeNull();
    expect(exampleOf(null)).toBeNull();
  });

  it("never mistake a visitor's own trip for the example", () => {
    // The same places, added by a visitor: their stops get random ids, never s0, s1…
    const d = file("antique-grand-tour");
    expect(exampleOf({ stops: d.stops.map((s, i) => ({ ...s, id: `Vq3x9Ka${i}` })) })).toBeNull();
  });

  it("swap a city example for the visitor's own town, keeping the look", () => {
    const d = file("heritage-edinburgh");
    const own = startOwnTrip(d, [place], blank);
    expect(own.stops).toEqual([]);
    expect(own.stickers).toEqual([]);
    expect(own.title).toBe("Manchester");
    expect(own.subtitle).toBe("53.48° N · 2.24° W");
    expect(own.theme).toEqual(d.theme);
    expect(own.font).toBe(d.font);
    expect(own.view).toEqual(d.view);
  });

  it("give a trip example a fresh title, and several places on a city example too", () => {
    const trip = startOwnTrip(file("southeast-asia"), [place], blank);
    expect([trip.title, trip.subtitle]).toEqual([blank.title, blank.subtitle]);
    expect(trip.visited).toEqual(file("southeast-asia").visited);
    const list = startOwnTrip(file("heritage-edinburgh"), [place, { name: "Leeds", lng: -1.55, lat: 53.8 }], blank);
    expect([list.title, list.subtitle]).toEqual([blank.title, blank.subtitle]);
  });

  it("keep what the visitor already changed", () => {
    const d = file("heritage-edinburgh");
    const mine = { ...d.stickers[0], id: "Zk81mPq2" };
    const own = startOwnTrip({ ...d, title: "Home", stickers: [...d.stickers, mine] }, [place], blank);
    expect(own.title).toBe("Home");
    expect(own.subtitle).toBe("53.48° N · 2.24° W");
    expect(own.stickers).toEqual([mine]);
  });

  it("leave a map alone once it's theirs", () => {
    const d = { ...file("heritage-edinburgh"), stops: [{ id: "Vq3x9Ka1", name: "Leeds", lng: -1.55, lat: 53.8, showLabel: true }] } as Design;
    expect(startOwnTrip(d, [place], blank)).toBe(d);
  });

  it("write coordinates for either hemisphere", () => {
    expect(coordsLine(151.2093, -33.8688)).toBe("33.87° S · 151.21° E");
    expect(coordsLine(0, 0)).toBe("0.00° N · 0.00° E");
  });
});
