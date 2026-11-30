// Engraved and Hand-coloured Mapsie Originals as finished 640px images for screens (iPhones draw SVG
// filters blurry). Uses the app's own filters (components/StickerFilters) in the fixed vintage
// colours, which print files apply live to the vector art, so screen and print match.
//
//   npx -y tsx@4.20.3 --tsconfig scripts/build/tsconfig.jsx.json scripts/build/originals-vintage.tsx public/stickers/originals [ids...]
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { chromium } from "playwright";
import sharp from "sharp";
import StickerFilters from "../../src/components/StickerFilters";
import { VINTAGE_COLOURS } from "../../src/lib/originals";

const SIZE = 512; // screens only (print draws from the vector art); phones show stickers at up to ~450px
const root = resolve(process.argv[2] ?? "public/stickers/originals");
const only = process.argv.slice(3);
const PAPERCUT = ["natural", "golden", "coastal", "meadow", "blush", "dusk"];
const defs = renderToStaticMarkup(React.createElement(StickerFilters, { prefix: "v", colors: VINTAGE_COLOURS }));

(async () => {
  const dirs = readdirSync(root, { withFileTypes: true }).filter((d) => d.isDirectory() && (!only.length || only.includes(d.name))).map((d) => d.name).sort();
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: SIZE + 80, height: SIZE + 80 }, deviceScaleFactor: 1 });
  await page.setContent(`<html><body style="margin:0;background:transparent">${defs}<img id="i" style="display:block;margin:40px;width:${SIZE}px;height:${SIZE}px"></body></html>`);
  let n = 0;
  for (const id of dirs) {
    const jobs: [string, string | undefined][] = [
      ["engraved", join(root, id, "line-classic.svg")],
      ["handcoloured", PAPERCUT.map((p) => join(root, id, `papercut-${p}.svg`)).find(existsSync)],
    ];
    for (const [style, base] of jobs) {
      if (!base || !existsSync(base)) continue;
      await page.evaluate(
        async ([src, f]) => {
          const img = document.getElementById("i") as HTMLImageElement;
          img.style.filter = `url(#v-${f})`;
          img.src = src;
          await img.decode();
        },
        ["data:image/svg+xml;base64," + readFileSync(base).toString("base64"), style],
      );
      await page.waitForTimeout(30);
      const png = await page.screenshot({ omitBackground: true, clip: { x: 20, y: 20, width: SIZE + 40, height: SIZE + 40 } });
      writeFileSync(join(root, id, `${style}.webp`), await sharp(png).resize(SIZE, SIZE, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } }).webp({ quality: 70, alphaQuality: 75, smartSubsample: true }).toBuffer());
    }
    if (++n % 100 === 0) console.log(n);
  }
  await browser.close();
  console.log(`vintage: ${n} stickers`);
  process.exit(0);
})();
