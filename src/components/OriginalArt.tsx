"use client";
import SafeImg from "@/components/SafeImg";
import { layerStyle } from "@/lib/emojiFx";
import { originalLayers, originalSrc, resolvePalette, type OriginalStyle } from "@/lib/originals";
import { useNearView } from "@/lib/useNearView";

/** A Mapsie Original in a style and colourway: an image, or layers for Hand-coloured. */
export default function OriginalArt({ id, style, palette, presetId, className = "" }: { id: string; style: OriginalStyle; palette: string; presetId: string; className?: string }) {
  const pal = resolvePalette(palette, presetId, style);
  const layers = originalLayers(id, style, pal);
  const [ref, near] = useNearView<HTMLSpanElement>(!!layers);
  if (!layers) return <SafeImg src={originalSrc(id, style, pal)} className={className} />;
  return (
    <span ref={ref} className={`relative block ${className} ${near ? "" : "rounded-full bg-ink/5"}`} aria-hidden>
      {near && layers.map((l, i) => (
        <span key={i} style={layerStyle(l) as React.CSSProperties} />
      ))}
    </span>
  );
}
