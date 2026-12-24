import { getProduct, isMounted, mountFit } from "./products";

type D = { frame: string; mount?: string; format?: "print" | "digital"; productId: string; orientation: "portrait" | "landscape" };

/** Poster width in real centimetres, so the frame and mount are drawn at true scale. */
const posterCm = (d: D) => {
  const p = getProduct(d.productId);
  return d.orientation === "portrait" ? p.widthCm : p.heightCm;
};
/**
 * A mount sits inside the frame, which stays the product's size; the poster is laid out
 * at the mount window's shape and fills it (as the print file does). `width` is the
 * width the poster is drawn at, so for a mounted poster it sets the scale: px per real cm.
 */
export const mountLayout = (d: D, width: number) => {
  const fit = isMounted(d) ? mountFit(d.productId, d.orientation) : null;
  if (!fit) return null;
  const pxCm = width / fit.window.w;
  return { pxCm, outerW: fit.poster.w * pxCm, outerH: fit.poster.h * pxCm };
};
/** Classic frames are about 2 cm wide. */
export const mouldingWidth = (d: D, width: number) => {
  if (d.frame === "none") return 0;
  const m = mountLayout(d, width);
  return Math.max(5, 2.1 * (m ? m.pxCm : width / posterCm(d)));
};
/** Everything drawn outside the poster on each side (left and right): frame moulding plus any mount. */
export const frameWidth = (d: D, width: number) => {
  const m = mountLayout(d, width);
  return mouldingWidth(d, width) + (m ? (m.outerW - width) / 2 : 0);
};

/**
 * The width to draw the poster at for a preview that would show an unmounted poster at
 * `base` px wide. A mount's window can be much narrower than the frame (an A4 one is
 * 13.5 of 21 cm), so a mounted poster is drawn smaller to keep the whole framed piece
 * about the size it used to be (poster plus a mount drawn round it, ~1.3x).
 */
export function posterWidthFor(d: D, base: number) {
  if (!isMounted(d) || d.frame === "none") return base;
  const outer = base * 1.3;
  let w = base;
  for (let i = 0; i < 5; i++) w = Math.max(60, outer - frameWidth(d, w) * 2);
  return Math.floor(w);
}
