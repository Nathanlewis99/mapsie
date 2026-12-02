// Emoji sticker styles without live filters (iPhones draw SVG filters blurry). See
// scripts/build/emoji-styles.tsx for how the files are made.
//
// A styled sticker is a stack of layers, drawn in a box 1.4x the sticker's size (the effects spill
// past its edge), centred on it:
//  - an image layer: a finished picture (watercolour, gold, die-cut, hand-coloured);
//  - a colour layer: one of the map's colours painted through a mask (stamp, engraved, neon, retro),
//    so it follows the map and stays sharp. Fine line uses the line drawing itself as its mask.
import { getArtStyle, stickerSrc, type ArtStyleId } from "./stickers";
import type { ThemeColors } from "./types";

export interface FxLayer {
  src: string;
  color?: string; // set: paint this colour through src (a mask); unset: show src as a picture
  margin: boolean; // drawn in the 1.4x box (pre-rendered files); false: the sticker's own box
  opacity?: string;
}

const fx = (finish: string, name: string, part?: string) => `/stickers/fx/${finish}/${name}${part ? `-${part}` : ""}.webp`;

/** The layers for an emoji sticker in an art style, or null when it's just the plain artwork. */
export function emojiLayers(name: string, art: ArtStyleId | undefined, c: ThemeColors): FxLayer[] | null {
  const a = getArtStyle(art);
  switch (a.finish) {
    case "none":
      return null;
    case "ink":
      return [{ src: stickerSrc(name, a.id), color: c.ink, margin: false }];
    case "watercolour":
    case "gold":
    case "diecut":
    case "handcoloured":
      return [{ src: fx(a.finish, name), margin: true }];
    case "stamp":
      return [{ src: fx("stamp", name, "ink"), color: c.ink, margin: true }];
    case "engraved":
      return [
        { src: fx("engraved", name, "paper"), color: c.paper, margin: true },
        { src: fx("engraved", name, "ink"), color: c.ink, margin: true },
      ];
    case "neon":
      return [
        { src: fx("neon", name, "accent"), color: c.accent, margin: true },
        { src: fx("neon", name, "core"), color: "#ffffff", margin: true },
      ];
    case "retro":
      return [
        { src: fx("retro", name, "paper"), color: c.paper, margin: true },
        { src: fx("retro", name, "accent"), color: c.accent, margin: true },
        { src: fx("retro", name, "ink"), color: c.ink, margin: true },
      ];
    default:
      return null;
  }
}

/** CSS for one layer, inside a positioned box the size of the sticker. */
export function layerStyle(l: FxLayer): Record<string, string> {
  const box: Record<string, string> = l.margin ? { position: "absolute", left: "-20%", top: "-20%", width: "140%", height: "140%" } : { position: "absolute", left: "0", top: "0", width: "100%", height: "100%" };
  if (l.opacity) box.opacity = l.opacity;
  if (!l.color) return { ...box, backgroundImage: `url("${l.src}")`, backgroundSize: "100% 100%" };
  const m = `url("${l.src}")`;
  return { ...box, backgroundColor: l.color, WebkitMaskImage: m, maskImage: m, WebkitMaskSize: "100% 100%", maskSize: "100% 100%", WebkitMaskRepeat: "no-repeat", maskRepeat: "no-repeat" };
}

/** The layers as HTML (for map markers built outside React). */
export function layersHtml(layers: FxLayer[]): string {
  const css = (s: Record<string, string>) => Object.entries(s).map(([k, v]) => `${k.replace(/[A-Z]/g, (x) => `-${x.toLowerCase()}`).replace(/^webkit/, "-webkit")}:${v.replace(/"/g, "'")}`).join(";");
  return `<span class="mapsie-fx" style="position:relative;display:block;width:100%;height:100%">${layers.map((l) => `<span style="${css(layerStyle(l))}"></span>`).join("")}</span>`;
}
