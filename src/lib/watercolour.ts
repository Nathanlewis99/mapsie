// The watercolour treatment for Mapsie Originals, in one place for both uses:
//  - scripts/build/originals-watercolour.mjs renders it once into 640px images for screens (iPhones
//    draw SVG filters blurry, so browsers get a finished image);
//  - print files apply it live to the vector artwork at whatever resolution the print needs, so a
//    big watercolour sticker on a 100x150cm print is as sharp as a small one.
// Values are in the units of a 640px sticker drawn in a 680px frame (FRAME), so the look is the same
// at every size. Keep the text between the markers plain: the build script reads it.
export const WATERCOLOUR_FRAME = { inset: 20, size: 640 } as const;
// WATERCOLOUR-PRIMITIVES-START
export const WATERCOLOUR_PRIMITIVES = `<feTurbulence type="fractalNoise" baseFrequency="0.009" numOctaves="3" seed="11" result="flow"/>
<feDisplacementMap in="SourceGraphic" in2="flow" scale="10" xChannelSelector="R" yChannelSelector="G" result="bled"/>
<feGaussianBlur in="bled" stdDeviation="2.7" result="bleed"/>
<feComponentTransfer in="bleed" result="bleedA"><feFuncA type="linear" slope="0.55"/></feComponentTransfer>
<feGaussianBlur in="bled" stdDeviation="0.7" result="soft"/>
<feComponentTransfer in="soft" result="wash"><feFuncA type="linear" slope="0.9"/></feComponentTransfer>
<feMorphology in="soft" operator="erode" radius="2.5" result="inner"/>
<feComposite in="soft" in2="inner" operator="out" result="rimRaw"/>
<feGaussianBlur in="rimRaw" stdDeviation="1.4" result="rimSoft"/>
<feColorMatrix in="rimSoft" type="matrix" values="0.62 0 0 0 0  0 0.62 0 0 0  0 0 0.62 0 0  0 0 0 0.42 0" result="rim"/>
<feMerge result="paint"><feMergeNode in="bleedA"/><feMergeNode in="wash"/><feMergeNode in="rim"/></feMerge>`;
// WATERCOLOUR-PRIMITIVES-END

/** The sticker as an SVG (for print): the vector papercut art through the watercolour treatment. */
export function watercolourSvg(baseUrl: string, filterId: string, px: number) {
  const { inset, size } = WATERCOLOUR_FRAME;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-inset} ${-inset} ${size + 2 * inset} ${size + 2 * inset}" width="${px}" height="${px}" style="display:block;overflow:visible">` +
    `<defs><filter id="${filterId}" x="-5%" y="-5%" width="110%" height="110%" filterUnits="objectBoundingBox" primitiveUnits="userSpaceOnUse" color-interpolation-filters="sRGB">${WATERCOLOUR_PRIMITIVES}</filter></defs>` +
    `<image href="${baseUrl}" x="0" y="0" width="${size}" height="${size}" filter="url(#${filterId})"/></svg>`
  );
}

/** The papercut colourway the watercolour is painted from: natural where there is one. */
export const WATERCOLOUR_BASES = ["natural", "golden", "coastal", "meadow", "blush", "dusk"];
