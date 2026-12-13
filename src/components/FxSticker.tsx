"use client";
import { emojiLayers, layerStyle } from "@/lib/emojiFx";
import { stickerSrc, getArtStyle, type ArtStyleId } from "@/lib/stickers";
import type { ThemeColors } from "@/lib/types";
import { useNearView } from "@/lib/useNearView";

/** An emoji sticker in an art style, sharp everywhere (layers instead of live filters). */
export default function FxSticker({ name, art, colors, className = "" }: { name: string; art: ArtStyleId | undefined; colors: ThemeColors; className?: string }) {
  const layers = emojiLayers(name, art, colors);
  const blend = getArtStyle(art).blend;
  const [ref, near] = useNearView<HTMLSpanElement>(!!layers);
  if (!layers)
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={stickerSrc(name, art)} alt="" loading="lazy" decoding="async" className={className} style={{ mixBlendMode: blend }} draggable={false} />
    );
  return (
    <span ref={ref} className={`relative block ${className} ${near ? "" : "rounded-full bg-ink/5"}`} style={{ mixBlendMode: blend }} aria-hidden>
      {near && layers.map((l, i) => (
        <span key={i} style={layerStyle(l) as React.CSSProperties} />
      ))}
    </span>
  );
}
