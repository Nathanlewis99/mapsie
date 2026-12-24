import { describe, expect, it } from "vitest";
import { PRODUCTS, designAspect, isMounted, mountFit, posterAspect, printTarget, prodigiItem } from "@/lib/products";

const framed = (productId: string, orientation: "portrait" | "landscape", mount: "white" | "none") => ({ productId, orientation, frame: "black", mount });

describe("mounted frames", () => {
  it("knows the mount window for every size we frame, smaller than the frame", () => {
    for (const p of PRODUCTS.filter((x) => !x.unframed)) {
      const f = mountFit(p.id, "portrait");
      expect(f, p.id).not.toBeNull();
      expect(f!.window.w).toBeLessThan(f!.poster.w);
      expect(f!.window.h).toBeLessThan(f!.poster.h);
      expect(prodigiItem({ productId: p.id, frame: "black", mount: "white" }).sku).toMatch(/^GLOBAL-CFPM-/);
    }
  });
  it("prints a mounted poster at exactly Prodigi's window, the right way round", () => {
    expect(printTarget(framed("a2", "portrait", "white"))).toEqual({ width: 3780, height: 5835, dpi: 300 });
    expect(printTarget(framed("a2", "landscape", "white"))).toEqual({ width: 5835, height: 3780, dpi: 300 });
    expect(designAspect(framed("a2", "landscape", "white"))).toBeCloseTo(3780 / 5835, 6);
  });
  it("leaves unmounted and digital designs at the poster's own shape", () => {
    expect(designAspect(framed("a2", "portrait", "none"))).toBe(posterAspect("a2", "portrait"));
    expect(designAspect({ ...framed("a2", "portrait", "white"), format: "digital" as const })).toBe(posterAspect("a2", "portrait"));
    expect(printTarget(framed("a3", "portrait", "none")).width).toBeGreaterThan(3000);
  });
  it("only counts a mount inside a frame", () => {
    expect(isMounted({ frame: "none", mount: "white" })).toBe(false);
    expect(isMounted({ frame: "black", mount: "none" })).toBe(false);
    expect(isMounted({ frame: "black", mount: "white" })).toBe(true);
  });
});

import { SWAP_CODE, TRY_ALPHABET, TRY_CODE } from "@/lib/etsyOptions";
describe("design-first Etsy codes", () => {
  it("finds a code in the personalisation box, however it's typed", () => {
    const codes = (t: string) => [...t.matchAll(TRY_CODE)].map((m) => m[1].toUpperCase());
    expect(codes("me@example.com MAP-7KQ2XD")).toEqual(["7KQ2XD"]);
    expect(codes("map 7kq2xd")).toEqual(["7KQ2XD"]);
    expect(codes("Map please, map7kq2xd")).toEqual(["PLEASE", "7KQ2XD"]); // each is checked against saved codes
    expect(codes("MAPSIE-A3-NONE")).toEqual([]);
  });
  it("never mixes up with switch codes, and avoids look-alike letters", () => {
    expect(SWAP_CODE.exec("MAP-7KQ2XD")).toBeNull();
    expect([..."MPS-7KQ2XD".matchAll(TRY_CODE)]).toEqual([]);
    expect(TRY_ALPHABET).not.toMatch(/[01OI]/);
  });
});
