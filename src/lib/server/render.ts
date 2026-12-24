import { printToken } from "./printToken";
import path from "path";
import { promises as fs } from "fs";
import type { Design } from "../types";
import { designAspect, isMounted, printTarget } from "../products";
import { rendersDir } from "./db";
import { internalUrl } from "./urls";

// How it works: a headless browser lays the poster out at the same CSS width the
// customer designed at, with the pixel density raised to hit 300 dpi.
//
// Two browser limits matter at poster sizes:
//  1. WebGL can't make a canvas much over ~8000 px, so the map layer is drawn at
//     most GL_MAX px and gently upscaled (A1 ≈ 1.3×, invisible in print). Text,
//     stickers and markers are HTML and stay at full 300 dpi.
//     (Exactly 8192 fails in SwiftShader; on a GPU box set PRINT_MAX_PX=16384.)
//  2. A single screenshot taller than ~8192 px wraps around. So we capture the
//     poster in horizontal strips and stitch them together.
const GL_MAX = Number(process.env.PRINT_MAX_PX ?? 7680);
const STRIP_PX = Number(process.env.PRINT_STRIP_PX ?? 4000); // smaller strips use less memory

export interface RenderOptions {
  glMax?: number; // largest map canvas, px
  stripPx?: number; // screenshot strip height, device px
}

/** Lighter settings for a retry after a failed render (low-memory machines). */
export const FALLBACK: RenderOptions = { glMax: Math.min(GL_MAX, 4096), stripPx: Math.min(STRIP_PX, 1200) };

export async function renderDesign(design: Design, fileName: string, opts: RenderOptions = {}) {
  const glMax = opts.glMax ?? GL_MAX;
  const stripPx = opts.stripPx ?? STRIP_PX;
  const { chromium } = await import("playwright");
  const sharp = (await import("sharp")).default;
  // A mounted frame prints only the mount's window, at its exact size (see products.ts).
  const target = printTarget(design);
  const cssW = design.view.refWidth;
  const cssH = Math.round(cssW * designAspect(design));
  const scale = target.width / cssW;
  const stripCss = Math.max(1, Math.floor(stripPx / scale));

  // --disable-dev-shm-usage: containers often have a tiny /dev/shm, which makes
  // large screenshots crawl or crash. Use normal temp space instead.
  const browser = await chromium.launch({
    args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--disable-dev-shm-usage"],
  });
  try {
    // The viewport is only one strip tall; the poster's size doesn't depend on it.
    // Each shot is a few px taller than the step between them, so neighbouring strips overlap: device
    // pixels don't divide evenly at this scale, and an exact fit left a hairline gap (white on the print).
    const OVERLAP = 4;
    const page = await browser.newPage({ viewport: { width: cssW, height: stripCss + OVERLAP }, deviceScaleFactor: scale });
    await page.addInitScript((max) => (window.__MAPSIE_GLMAX = max), glMax);
    const base = internalUrl();
    await page.goto(`${base}/print/${design.id}?t=${printToken(design.id)}`, { waitUntil: "networkidle", timeout: 300_000 });
    // Poll on a timer: at print density each animation frame is slow.
    await page.waitForFunction(() => window.__MAPSIE_READY === true || !!window.__MAPSIE_ERROR, null, { timeout: 420_000, polling: 1000 });
    const failed = await page.evaluate(() => window.__MAPSIE_ERROR);
    if (failed) throw new Error(`Map failed to render: ${failed}`);

    const width = Math.round(cssW * scale);
    // A mount's window must be matched exactly (Prodigi fills it): rounding the layout can be a px or two out.
    const height = isMounted(design) ? target.height : Math.round(cssH * scale);
    const strips: { input: Buffer; top: number; left: 0 }[] = [];
    for (let y = 0; y < cssH; y += stripCss) {
      // Slide the poster up under the viewport instead of scrolling the page.
      await page.evaluate((offset) => {
        const el = document.getElementById("poster")!;
        el.style.transform = `translateY(${-offset}px)`;
        return new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      }, y);
      const shot = await page.screenshot({ type: "png", timeout: 300_000 });
      // Floor: a strip starts at or above where the last one's pixels reach, never below it.
      const top = Math.floor(y * scale);
      const h = Math.min((await sharp(shot).metadata()).height!, height - top);
      if (h <= 0) break;
      strips.push({ input: await sharp(shot).extract({ left: 0, top: 0, width, height: h }).toBuffer(), top, left: 0 });
    }

    const out = path.join(await rendersDir(), fileName);
    await sharp({ create: { width, height, channels: 4, background: "#ffffff" } })
      .composite(strips)
      .withMetadata({ density: target.dpi })
      .png({ compressionLevel: 6 })
      .toFile(out);

    const mapDpi = Math.round(Math.min(1, glMax / Math.max(width, height)) * target.dpi);
    const stat = await fs.stat(out);
    return { file: fileName, width, height, dpi: target.dpi, mapDpi, bytes: stat.size };
  } finally {
    await browser.close();
  }
}
