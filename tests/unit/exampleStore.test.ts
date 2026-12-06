import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { useEditor } from "../../src/lib/store";
import { exampleOf } from "../../src/lib/adExamples";
import { TEMPLATES } from "../../src/lib/templates";
import { normalizeDesign, type Design } from "../../src/lib/types";

// (The editor also keeps the map in the browser's storage, which a test doesn't have: hush that warning.)
beforeAll(() => void vi.spyOn(console, "warn").mockImplementation(() => {}));

const file = (id: string) => normalizeDesign(JSON.parse(readFileSync(path.join(__dirname, "../../public/examples/designs", `${id}.json`), "utf8")) as Design);
const ed = () => useEditor.getState();

describe("an ad's example in the editor", () => {
  beforeEach(() => ed().load(file("heritage-edinburgh")));

  it("is swapped for the first place they search for, and the next place joins theirs", () => {
    expect(exampleOf(ed().design)).toBe("heritage-edinburgh");
    ed().addStop({ name: "York", lng: -1.0815, lat: 53.9591 });
    let d = ed().design;
    expect(d.stops.map((s) => s.name)).toEqual(["York"]);
    expect([d.title, d.subtitle, d.stickers.length, d.theme.presetId]).toEqual(["York", "53.96° N · 1.08° W", 0, "heritage"]);
    ed().addStop({ name: "Whitby", lng: -0.6149, lat: 54.4863 });
    d = ed().design;
    expect(d.stops.map((s) => s.name)).toEqual(["York", "Whitby"]);
    expect(d.title).toBe("York");
  });

  it("comes back with undo", () => {
    ed().addStop({ name: "York", lng: -1.0815, lat: 53.9591 });
    ed().undo();
    expect(exampleOf(ed().design)).toBe("heritage-edinburgh");
    expect(ed().design.stickers.length).toBe(2);
  });

  it("is swapped for a place tapped on the map, titled once the place's name arrives", () => {
    const id = ed().addStopAt(-1.55, 53.8, "Finding place…");
    expect(ed().design.stops.length).toBe(1);
    ed().nameStopQuietly(id, "Leeds");
    expect([ed().design.title, ed().design.stops[0].name]).toEqual(["Leeds", "Leeds"]);
    // A later tapped stop doesn't rename the map.
    const next = ed().addStopAt(-1.08, 53.96, "Finding place…");
    ed().nameStopQuietly(next, "York");
    expect(ed().design.title).toBe("Leeds");
  });

  it("keeps its look for a described trip when asked, and takes the trip's own look otherwise", () => {
    const t = TEMPLATES[0];
    const look = ed().design.theme;
    ed().applyTemplate(t, true);
    expect(ed().design.theme).toEqual(look);
    expect(ed().design.title).toBe(t.title);
    expect(exampleOf(ed().design)).toBeNull();
    // Not kept: the trip starts from a plain map, without the example's title font, pins or shading.
    ed().load(file("southeast-asia"));
    expect([ed().design.font, ed().design.visited.show]).toEqual(["pacifico", true]);
    const other = TEMPLATES.find((x) => x.preset !== "tropical")!;
    ed().applyTemplate(other);
    const d = ed().design;
    expect(d.theme.presetId).toBe(other.preset);
    expect([d.font, d.visited.show, d.markers.style]).toEqual(["playfair", false, "number"]);
  });

  it("leaves a visitor's own look alone when they describe a new trip", () => {
    ed().addStop({ name: "York", lng: -1.0815, lat: 53.9591 });
    ed().set({ font: "pacifico" });
    ed().applyTemplate(TEMPLATES[0]);
    expect(ed().design.font).toBe("pacifico");
  });
});
