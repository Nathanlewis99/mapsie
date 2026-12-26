/* eslint-disable @next/next/no-img-element */
// Photos of a real Mapsie print as it arrived (A2, brown frame, white mount, Dec 2026).
// Web copies in public/real (800 and 1400 px WebP, 1400 px JPEG), metadata stripped.
export const REAL_PHOTOS = [
  { id: "a2-framed-straight", w: 1400, h: 950, alt: "A Mapsie travel map of an Australian road trip, A2 in a brown frame with a white mount, held up at home" },
  { id: "a2-framed-angle", w: 1400, h: 1050, alt: "The same framed Mapsie print seen at an angle, showing the stickers, photos and route" },
  { id: "a2-framed-front", w: 1400, h: 962, alt: "The framed Mapsie print close up: numbered stops, place names and hand-drawn stickers" },
] as const;

export function RealPhoto({ i = 0, className = "", wrap = "", sizes = "(min-width: 1024px) 50vw, 100vw", eager = false }: { i?: number; className?: string; wrap?: string; sizes?: string; eager?: boolean }) {
  const p = REAL_PHOTOS[i];
  return (
    <picture className={`block ${wrap}`}>
      <source type="image/webp" srcSet={`/real/${p.id}-800.webp 800w, /real/${p.id}-1400.webp 1400w`} sizes={sizes} />
      <img src={`/real/${p.id}-1400.jpg`} width={p.w} height={p.h} alt={p.alt} loading={eager ? "eager" : "lazy"} decoding="async" className={className} />
    </picture>
  );
}

/** Homepage: the real thing, as it arrived. */
export default function RealPrints() {
  return (
    <section className="max-w-6xl mx-auto px-6 py-16">
      <h2 className="font-display text-4xl font-extrabold text-center">
        This is what <span className="text-coral">arrives</span>
      </h2>
      <p className="text-center text-ink/60 mt-3 max-w-xl mx-auto">
        A real Mapsie print, straight out of the box: A2, brown frame, white mount. Fifteen stops, their stickers and two holiday photos.
      </p>
      <div className="mt-10 grid grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
        <RealPhoto i={0} wrap="col-span-2 lg:col-span-1" className="w-full aspect-[4/3] object-cover rounded-3xl shadow-sm" sizes="(min-width: 1024px) 33vw, 100vw" />
        <RealPhoto i={1} className="w-full aspect-[4/3] object-cover rounded-3xl shadow-sm" sizes="(min-width: 1024px) 33vw, 50vw" />
        <RealPhoto i={2} className="w-full aspect-[4/3] object-cover rounded-3xl shadow-sm" sizes="(min-width: 1024px) 33vw, 50vw" />
      </div>
    </section>
  );
}
