import { describe, expect, it } from "vitest";
import type { StyleSpecification } from "maplibre-gl";
import { PRESETS, buildStyle, showSeaDepth, themeFromPreset } from "../../src/lib/themes";

const base = { version: 8, sources: {}, layers: [{ id: "background", type: "background" }, { id: "water", type: "fill", source: "x", "source-layer": "water" }] } as unknown as StyleSpecification;
const ids = (preset: string, seaDepth?: boolean) => {
  const t = { ...themeFromPreset(PRESETS.find((p) => p.id === preset)!), ...(seaDepth === undefined ? {} : { seaDepth }) };
  return { on: showSeaDepth(t), layers: buildStyle(base, t, { seaTiles: "pmtiles://x" }).layers.map((l) => l.id) };
};

describe("sea depth lines", () => {
  it("draw on every style when switched on", () => {
    for (const p of ["poster", "antique", "watercolour", "heritage", "touring", "vintage"]) expect(ids(p, true).layers).toContain("mapsie-sea-depth");
  });
  it("keep a poster's sea flat (lines, no deepening tint)", () => {
    expect(ids("poster", true).layers).not.toContain("mapsie-sea-tint");
  });
  it("stay off by default on poster, antique and watercolour maps", () => {
    for (const p of ["poster", "antique", "watercolour"]) expect(ids(p).on).toBe(false);
  });
});
