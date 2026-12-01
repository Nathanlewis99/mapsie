// Emoji sticker styles as finished files, so iPhones draw them sharp (they render SVG filters blurry).
// Uses the app's own filters (components/StickerFilters).
//
//  - Styles that don't depend on the map (watercolour, gold, die-cut, hand-coloured in Victorian ink)
//    are rendered once as images:            public/stickers/fx/<finish>/<name>.webp
//  - Styles in the map's own colours (stamp, engraved, neon, retro) are rendered as one mask per colour
//    (white, with the shape in the alpha):    public/stickers/fx/<finish>/<name>-<colour>.webp
//    The page paints the map's colour through each mask (CSS mask-image: crisp, and recolours live).
//    "Fine line" needs no files: the line drawing itself is the mask.
//
// Everything is drawn with a 20% margin on each side (the effects spill past the sticker's edge).
//
//   npx -y tsx@4.20.3 --tsconfig scripts/build/tsconfig.jsx.json scripts/build/emoji-styles.tsx [names...]
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { chromium, type Page } from "playwright";
import sharp from "sharp";
import StickerFilters from "../../src/components/StickerFilters";
import { getArtStyle, stickerSrc, type ArtStyleId, type Finish } from "../../src/lib/stickers";
import { VINTAGE_COLOURS } from "../../src/lib/originals";
import type { ThemeColors } from "../../src/lib/types";

const SIZE = 512; // the sticker itself; the image is 1.4x that with the margin (sharp in the big phone preview)
const CANVAS = Math.round(SIZE * 1.4);
const OUT = "public/stickers/fx";
const only = process.argv.slice(2);

const BASE: ThemeColors = { ...VINTAGE_COLOURS };
const NONE = "transparent";
// Which art style each finish uses (the same as ART_STYLES), and how it's made.
const JOBS: { finish: Finish; art: ArtStyleId; layers: { name: string; colors: Partial<ThemeColors>; channel?: "r" }[] }[] = [
  { finish: "watercolour", art: "watercolour", layers: [{ name: "", colors: {} }] },
  { finish: "gold", art: "gold", layers: [{ name: "", colors: {} }] },
  { finish: "diecut", art: "sticker", layers: [{ name: "", colors: {} }] },
  { finish: "handcoloured", art: "handcoloured", layers: [{ name: "", colors: VINTAGE_COLOURS }] },
  { finish: "stamp", art: "stamp", layers: [{ name: "ink", colors: { ink: "#ffffff" } }] },
  { finish: "engraved", art: "engraved", layers: [{ name: "paper", colors: { ink: NONE, paper: "#ffffff" } }, { name: "ink", colors: { ink: "#ffffff", paper: NONE } }] },
  { finish: "neon", art: "neon", layers: [{ name: "accent", colors: { accent: "#ffffff" } }, { name: "core", colors: { accent: NONE } }] },
  // Retro's colour tables need solid colours: probe each with white against black and read the red channel.
  {
    finish: "retro",
    art: "retro",
    layers: [
      { name: "ink", colors: { ink: "#ffffff", accent: "#000000", paper: "#000000" }, channel: "r" },
      { name: "accent", colors: { ink: "#000000", accent: "#ffffff", paper: "#000000" }, channel: "r" },
      { name: "paper", colors: { ink: "#000000", accent: "#000000", paper: "#ffffff" }, channel: "r" },
    ],
  },
];

function names(): string[] {
  const set = new Set<string>();
  for (const d of ["public/stickers", "public/stickers/color", "public/stickers/flat", "public/stickers/line"])
    for (const f of readdirSync(d)) if (f.endsWith(".svg")) set.add(f.slice(0, -4));
  return [...set].filter((n) => !only.length || only.includes(n)).sort();
}

async function render(page: Page, svg: string, colors: ThemeColors, finish: Finish) {
  const defs = renderToStaticMarkup(<StickerFilters prefix="e" colors={colors} />);
  await page.setContent(
    `<html><body style="margin:0;background:transparent">${defs}<div style="width:${CANVAS}px;height:${CANVAS}px;display:grid;place-items:center"><img id="i" style="width:${SIZE}px;height:${SIZE}px;filter:url(#e-${finish})"></div></body></html>`,
  );
  await page.evaluate(async (src) => {
    const img = document.getElementById("i") as HTMLImageElement;
    img.src = src;
    await img.decode();
  }, "data:image/svg+xml;base64," + Buffer.from(svg).toString("base64"));
  await page.waitForTimeout(40);
  return page.screenshot({ omitBackground: true, clip: { x: 0, y: 0, width: CANVAS, height: CANVAS } });
}

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: CANVAS, height: CANVAS }, deviceScaleFactor: 1 });
  const list = names();
  let n = 0;
  for (const job of JOBS) {
    mkdirSync(join(OUT, job.finish), { recursive: true });
    if (getArtStyle(job.art).finish !== job.finish) throw new Error(`art style ${job.art} isn't the ${job.finish} finish`);
    for (const name of list) {
      const svg = readFileSync(join("public", stickerSrc(name, job.art))).toString();
      for (const layer of job.layers) {
        const png = await render(page, svg, { ...BASE, ...layer.colors }, job.finish);
        let img = sharp(png);
        if (layer.name) {
          // A mask: white, with the shape (or, for retro, the red channel) as its alpha.
          const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
          for (let i = 0; i < data.length; i += 4) {
            const a = layer.channel === "r" ? Math.round((data[i] * data[i + 3]) / 255) : data[i + 3];
            data[i] = data[i + 1] = data[i + 2] = 255;
            data[i + 3] = a;
          }
          img = sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } });
        }
        const file = join(OUT, job.finish, `${name}${layer.name ? `-${layer.name}` : ""}.webp`);
        writeFileSync(file, await img.webp({ quality: 80, alphaQuality: 85 }).toBuffer());
      }
      n++;
    }
    console.log(job.finish, list.length);
  }
  await browser.close();
  console.log(`emoji styles: ${n} files`);
  process.exit(0);
})();
