"use client";
import { useEffect, useRef } from "react";
import StickerFilters, { filterId } from "@/components/StickerFilters";
import { FONTS, fontBold, fontCss } from "@/lib/fonts";
import { ART_STYLES, getArtStyle, stickerSrc, type ArtStyleId } from "@/lib/stickers";
import { PAINTED, PALETTE_NAMES, PALETTE_SWATCH, getOriginal, originalFinish, originalSrc, resolvePalette, type OriginalStyle } from "@/lib/originals";
import { PHOTO_BORDERS, PHOTO_BORDER_COLOURS, PHOTO_FILTERS, PHOTO_SHAPES, buildPhoto, photoLook, type PhotoBorder, type PhotoFilter, type PhotoShape } from "@/lib/photoStyle";
import type { Design, Sticker, TextEffect } from "@/lib/types";

/**
 * Phones: one sticker, big, with everything you can change about it underneath. Opened from the
 * sticker's "Edit" button; changes apply to the map as you make them.
 */
const PREFIX = "edit";
const STYLE_NAMES: Record<OriginalStyle, string> = { papercut: "Papercut", line: "Line", painted: "Painted", engraved: "Engraved", handcoloured: "Hand-coloured" };

export default function StickerEditor({
  sticker: st,
  design,
  effects,
  onChange,
  onDuplicate,
  onFront,
  onDelete,
  onClose,
}: {
  sticker: Sticker;
  design: Design;
  effects: { id: TextEffect; label: string; preview: React.CSSProperties }[];
  onChange: (patch: Partial<Sticker>, key?: string) => void;
  onDuplicate: () => void;
  onFront: () => void;
  onDelete: () => void;
  onClose: () => void;
}) {
  const c = design.theme.colors;
  const chip = (on: boolean) => `shrink-0 rounded-2xl border-2 px-3 py-2 text-sm font-extrabold transition ${on ? "border-coral bg-coral/10" : "border-ink/10 bg-white"}`;

  // What the sticker looks like, at a given style/palette/art (for the big preview and the choices).
  const origImg = (style: OriginalStyle, palette: string, cls: string) => {
    const finish = originalFinish(style);
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={originalSrc(st.name!, style, resolvePalette(palette, design.theme.presetId, style))}
        alt=""
        className={cls}
        style={finish ? { filter: `url(#${filterId(PREFIX, finish)})` } : undefined}
      />
    );
  };
  const emojiImg = (art: ArtStyleId, cls: string) => {
    const a = getArtStyle(art);
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={stickerSrc(st.name!, art)} alt="" className={cls} style={a.finish !== "none" ? { filter: `url(#${filterId(PREFIX, a.finish)})` } : undefined} />
    );
  };

  // Photos are built by the same code as on the map, so the preview matches.
  const photoBox = useRef<HTMLDivElement>(null);
  const photoKey = JSON.stringify([st.src.length, st.photoShape, st.photoBorder, st.photoBorderColor, st.photoFilter, st.photoAspect]);
  useEffect(() => {
    if (st.kind !== "photo" || !photoBox.current) return;
    const { el } = buildPhoto(st, 220);
    photoBox.current.replaceChildren(el);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [photoKey]);

  const big = "w-[min(62vw,260px)] h-[min(62vw,260px)] object-contain";
  const preview =
    st.kind === "original" && st.name ? (
      origImg(st.origStyle ?? "papercut", st.palette ?? "auto", big)
    ) : st.kind === "sticker" && st.name ? (
      emojiImg(st.art ?? "cartoon", big)
    ) : st.kind === "photo" ? (
      <div ref={photoBox} />
    ) : (
      <div
        className="max-w-[80vw] text-center break-words"
        style={{ fontFamily: fontCss(st.font ?? "caveat"), fontWeight: fontBold(st.font ?? "caveat"), color: st.color ?? c.ink, fontSize: 40, lineHeight: 1.1, ...(effects.find((e) => e.id === (st.effect ?? "glow"))?.preview ?? {}) }}
      >
        {st.text || "Your note"}
      </div>
    );

  const origStyles: OriginalStyle[] = st.kind === "original" && st.name ? ["papercut", "line", "engraved", "handcoloured", ...(PAINTED.has(st.name) ? (["painted"] as OriginalStyle[]) : [])] : [];
  const style = st.origStyle ?? "papercut";
  const paletteBase = style === "handcoloured" ? "papercut" : style;
  const palettes = st.kind === "original" && st.name && (paletteBase === "papercut" || paletteBase === "line") ? [...(getOriginal(st.name)?.[paletteBase] ?? [])].sort((a, b) => Number(b === "natural") - Number(a === "natural")) : [];

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-cream" role="dialog" aria-label="Edit sticker">
      <StickerFilters prefix={PREFIX} colors={c} />
      <div className="flex items-center justify-between px-4 h-14 border-b border-ink/10 shrink-0">
        <div className="font-display text-lg font-extrabold">Edit sticker</div>
        <button onClick={onClose} className="rounded-full bg-coral px-5 py-2 font-extrabold text-white">Done</button>
      </div>

      {/* the sticker, big, on the map's own colours */}
      <div className="shrink-0 grid place-items-center py-5" style={{ background: `radial-gradient(circle, ${c.land} 0%, ${c.water} 140%)` }}>
        <div style={{ transform: `rotate(${st.rotation}deg)` }}>{preview}</div>
      </div>

      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-5">
        {st.kind === "text" && (
          <section className="space-y-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-ink/50">Text</h3>
            <textarea value={st.text ?? ""} onChange={(e) => onChange({ text: e.target.value }, `text-${st.id}`)} rows={2} placeholder="Type your note" className="w-full rounded-2xl border-2 border-ink/10 bg-white px-3 py-2 font-semibold outline-none focus:border-coral" />
            <div className="flex gap-2 overflow-x-auto pb-1">
              {FONTS.map((f) => (
                <button key={f.id} onClick={() => onChange({ font: f.id })} className={chip((st.font ?? "caveat") === f.id)} style={{ fontFamily: f.css, fontWeight: f.bold }}>
                  {f.name}
                </button>
              ))}
            </div>
            <div className="flex gap-2 overflow-x-auto pb-1">
              {effects.map((e) => (
                <button key={e.id} onClick={() => onChange({ effect: e.id })} className={chip((st.effect ?? "glow") === e.id)}>
                  {e.label}
                </button>
              ))}
            </div>
            <label className="flex items-center gap-3 text-sm font-semibold">
              <span className="w-20">Colour</span>
              <input type="color" value={st.color ?? c.ink} onChange={(e) => onChange({ color: e.target.value }, `color-${st.id}`)} className="w-9 h-9 rounded-lg border-0 p-0 bg-transparent" />
            </label>
            <label className="flex items-center gap-3 text-sm font-semibold">
              <span className="w-20">Curve</span>
              <input type="range" min={-100} max={100} step={5} value={st.curve ?? 0} onChange={(e) => onChange({ curve: Number(e.target.value) || undefined }, `curve-${st.id}`)} className="flex-1 accent-coral" />
            </label>
          </section>
        )}

        {origStyles.length > 0 && (
          <section className="space-y-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-ink/50">Style</h3>
            <div className="flex gap-2 overflow-x-auto pb-1">
              {origStyles.map((s) => (
                <button key={s} onClick={() => onChange({ origStyle: s, palette: "auto" })} className={`${chip(style === s)} flex flex-col items-center gap-1 !px-2`}>
                  {origImg(s, "auto", "w-16 h-16")}
                  <span className="text-xs">{STYLE_NAMES[s]}</span>
                </button>
              ))}
            </div>
          </section>
        )}
        {st.kind === "original" && st.name && style !== "painted" && style !== "engraved" && (
          <section className="space-y-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-ink/50">Colours</h3>
            <div className="flex gap-2 overflow-x-auto pb-1">
              {["auto", ...palettes].map((p) => (
                <button key={p} onClick={() => onChange({ palette: p })} className={`${chip((st.palette ?? "auto") === p)} flex flex-col items-center gap-1 !px-2`}>
                  {origImg(style, p, "w-16 h-16")}
                  <span className="text-xs whitespace-nowrap">{p === "auto" ? "Match map" : PALETTE_NAMES[paletteBase][p] ?? p}</span>
                  {p !== "auto" && PALETTE_SWATCH[p] && (
                    <span className="flex gap-0.5">{PALETTE_SWATCH[p].map((col) => <span key={col} className="w-2.5 h-2.5 rounded-full" style={{ background: col }} />)}</span>
                  )}
                </button>
              ))}
            </div>
          </section>
        )}

        {st.kind === "sticker" && st.name && (
          <section className="space-y-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-ink/50">Style</h3>
            <div className="grid grid-cols-4 gap-2">
              {ART_STYLES.map((a) => (
                <button key={a.id} onClick={() => onChange({ art: a.id, src: stickerSrc(st.name!, a.id) })} className={`${chip((st.art ?? "cartoon") === a.id)} flex flex-col items-center gap-1 !px-1`}>
                  {emojiImg(a.id, "w-12 h-12")}
                  <span className="text-[11px] leading-tight text-center">{a.name}</span>
                </button>
              ))}
            </div>
          </section>
        )}

        {st.kind === "photo" && (() => {
          const look = photoLook(st);
          const colours = [...PHOTO_BORDER_COLOURS, { id: c.accent, label: "Map accent" }, { id: c.ink, label: "Map ink" }];
          return (
            <>
              <section className="space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-ink/50">Shape</h3>
                <div className="flex gap-2 overflow-x-auto pb-1">
                  {PHOTO_SHAPES.map((x) => <button key={x.id} onClick={() => onChange({ photoShape: x.id as PhotoShape })} className={chip(look.shape === x.id)}>{x.label}</button>)}
                </div>
              </section>
              <section className="space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-ink/50">Border</h3>
                <div className="flex gap-2 overflow-x-auto pb-1">
                  {PHOTO_BORDERS.map((x) => <button key={x.id} onClick={() => onChange({ photoBorder: x.id as PhotoBorder })} className={chip((st.photoBorder ?? "classic") === x.id)}>{x.label}</button>)}
                </div>
                {look.border !== "none" && (
                  <div className="flex gap-2 flex-wrap">
                    {colours.map((col) => (
                      <button key={col.label} title={col.label} aria-label={col.label} onClick={() => onChange({ photoBorderColor: col.id })} className={`w-9 h-9 rounded-full border-2 ${look.colour.toLowerCase() === col.id.toLowerCase() ? "ring-2 ring-coral border-white" : "border-ink/10"}`} style={{ background: col.id }} />
                    ))}
                  </div>
                )}
              </section>
              <section className="space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-ink/50">Photo style</h3>
                <div className="flex gap-2 overflow-x-auto pb-1">
                  {PHOTO_FILTERS.map((x) => <button key={x.id} onClick={() => onChange({ photoFilter: x.id as PhotoFilter })} className={chip((st.photoFilter ?? "none") === x.id)}>{x.label}</button>)}
                </div>
              </section>
            </>
          );
        })()}

        <section className="space-y-1">
          <h3 className="text-xs font-bold uppercase tracking-wider text-ink/50">Size and angle</h3>
          <label className="flex items-center gap-3 text-sm font-semibold">
            <span className="w-20">Size</span>
            <input type="range" min={st.kind === "text" ? 1 : 3} max={st.kind === "text" ? 12 : 40} step={0.25} value={st.size} onChange={(e) => onChange({ size: Number(e.target.value) }, `size-${st.id}`)} className="flex-1 accent-coral" />
          </label>
          <label className="flex items-center gap-3 text-sm font-semibold">
            <span className="w-20">Angle</span>
            <input type="range" min={-180} max={180} step={1} value={st.rotation} onChange={(e) => onChange({ rotation: Number(e.target.value) }, `rot-${st.id}`)} className="flex-1 accent-coral" />
            {st.rotation !== 0 && <button onClick={() => onChange({ rotation: 0 })} className="text-xs font-bold text-coral-dark">Straighten</button>}
          </label>
        </section>

        <section className="grid grid-cols-3 gap-2 pb-6">
          <button onClick={onDuplicate} className="rounded-2xl border-2 border-ink/10 bg-white py-3 text-sm font-extrabold">⧉ Duplicate</button>
          <button onClick={onFront} className="rounded-2xl border-2 border-ink/10 bg-white py-3 text-sm font-extrabold">⬆ To front</button>
          <button onClick={onDelete} className="rounded-2xl border-2 border-coral/30 bg-coral/10 py-3 text-sm font-extrabold text-coral-dark">🗑 Delete</button>
        </section>
      </div>
    </div>
  );
}
