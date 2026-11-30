// Watercolour Mapsie Originals, rendered once into images (watercolour.webp), so the look doesn't
// depend on the browser drawing SVG filters (iPhones draw them blurry). Paper grain and bleed come
// from the same watercolour filter the emoji stickers use, applied here at high resolution.
//
//   node scripts/build/originals-watercolour.mjs public/stickers/originals [ids...]
import { readdirSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { chromium } from "playwright";
import sharp from "sharp";

const SIZE = 640;
const root = resolve(process.argv[2] ?? "public/stickers/originals");
const only = process.argv.slice(3);
const BASES = ["natural", "golden", "coastal", "meadow", "blush", "dusk"];

// The treatment itself lives in src/lib/watercolour.ts (print uses it too), read from there.
const lib = readFileSync(new URL("../../src/lib/watercolour.ts", import.meta.url), "utf8");
const PRIMS = /WATERCOLOUR_PRIMITIVES = `([\s\S]*?)`;/.exec(lib)[1];
const FILTER = `<svg width="0" height="0" style="position:absolute"><filter id="wc" x="-5%" y="-5%" width="110%" height="110%" filterUnits="objectBoundingBox" primitiveUnits="userSpaceOnUse" color-interpolation-filters="sRGB">${PRIMS}</filter></svg>`;

const dirs = readdirSync(root, { withFileTypes: true }).filter((d) => d.isDirectory() && (!only.length || only.includes(d.name))).map((d) => d.name).sort();
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: SIZE + 80, height: SIZE + 80 }, deviceScaleFactor: 1 });
await page.setContent(`<html><body style="margin:0;background:transparent">${FILTER}<img id="i" style="display:block;margin:40px;width:${SIZE}px;height:${SIZE}px;filter:url(#wc)"></body></html>`);
let n = 0;
for (const id of dirs) {
  const base = BASES.map((p) => join(root, id, `papercut-${p}.svg`)).find(existsSync);
  if (!base) continue;
  await page.evaluate(async (src) => {
    const img = document.getElementById("i");
    img.src = src;
    await img.decode();
  }, "data:image/svg+xml;base64," + readFileSync(base).toString("base64"));
  await page.waitForTimeout(30);
  const png = await page.screenshot({ omitBackground: true, clip: { x: 20, y: 20, width: SIZE + 40, height: SIZE + 40 } });
  writeFileSync(join(root, id, "watercolour.webp"), await sharp(png).resize(SIZE, SIZE, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } }).webp({ quality: 74, alphaQuality: 80, smartSubsample: true }).toBuffer());
  if (++n % 100 === 0) console.log(n);
}
await browser.close();
console.log(`watercolour: ${n} stickers`);
