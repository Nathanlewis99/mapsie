"use client";
import { emojiLayers, layerStyle } from "@/lib/emojiFx";
import { stickerSrc, getArtStyle, type ArtStyleId } from "@/lib/stickers";
import type { ThemeColors } from "@/lib/types";

/** An emoji sticker in an art style, sharp everywhere (layers instead of live filters). */
export default function FxSticker({ name, art, colors, className = "" }: { name: string; art: ArtStyleId | undefined; colors: ThemeColors; className?: string }) {
  const layers = emojiLayers(name, art, colors);
  const blend = getArtStyle(art).blend;
  if (!layers)
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={stickerSrc(name, art)} alt="" className={className} style={{ mixBlendMode: blend }} draggable={false} />
    );
  return (
    <span className={`relative block ${className}`} style={{ mixBlendMode: blend }} aria-hidden>
      {layers.map((l, i) => (
        <span key={i} style={layerStyle(l) as React.CSSProperties} />
      ))}
    </span>
  );
}
