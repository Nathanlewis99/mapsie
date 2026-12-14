"use client";
import { seaContourTiles } from "@/lib/seaDepth";
import { stopDateText, tripStart } from "@/lib/dates";
import { useEffect, useRef, useState } from "react";
import maplibregl, { Map as MLMap, Marker } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { DEFAULT_TEXT, type Design, type FontId, type Sticker, type Stop } from "@/lib/types";
import { buildStyle, loadBaseStyle, lookOf, WASH_COLOURS } from "@/lib/themes";
import { visitedPalette } from "@/lib/lookMatch";
import { buildLegs, routeGeoJSON, stopsBounds } from "@/lib/geo";
import { loadCountries, visitedCountries } from "@/lib/countries";
import { fontBold, fontCss } from "@/lib/fonts";
import { getArtStyle, stickerSrc } from "@/lib/stickers";
import { buildPhoto } from "@/lib/photoStyle";
import { getOriginal, originalFinish, originalLayers, originalSrc, resolvePalette, vintageSource, vintageSvg } from "@/lib/originals";
import { WATERCOLOUR_BASES, watercolourSvg } from "@/lib/watercolour";
import { emojiLayers, layersHtml } from "@/lib/emojiFx";
import { filterId } from "./StickerFilters";
import { TINY_PIN } from "@/lib/legibility";

export interface MapHandlers {
  onView?: (v: Design["view"]) => void;
  /** Editor: names of the stops that are outside the printed map area (empty when all fit). */
  onOffFrame?: (names: string[], loose?: boolean) => void;
  onStopMove?: (id: string, lng: number, lat: number) => void;
  onStickerMove?: (id: string, lng: number, lat: number) => void;
  onStickerChange?: (id: string, patch: Partial<Sticker>) => void;
  onStickerSelect?: (id: string | null) => void;
  onLabelSelect?: (stopId: string | null) => void;
  /** A transport icon was tapped: the stop that leg leads to. */
  onLegSelect?: (stopId: string) => void;
  onLabelChange?: (stopId: string, patch: Partial<Stop>) => void;
  onMapClick?: (lng: number, lat: number) => void;
  onDropSticker?: (src: string, lng: number, lat: number) => void;
  /** The title block or subtitle was dragged to a new spot (% of poster width). */
  onTextMove?: (which: "title" | "subtitle", offset: [number, number]) => void;
  /** The compass was dragged to a new spot (its centre, as a share of the map's width and height). */
  onCompassMove?: (at: [number, number]) => void;
}

interface Props {
  design: Design;
  width: number; // poster width in CSS px (sizes are relative to this)
  height: number; // map area height
  mapWidth: number; // map area width
  editable: boolean;
  print?: boolean;
  selectedSticker?: string | null;
  selectedLabel?: string | null;
  fitRequest?: number;
  handlers?: MapHandlers;
  filterPrefix?: string; // id prefix of this poster's sticker filters
  /** The poster is shown this much larger than its layout size: draw the map sharper to match. */
  renderScale?: number;
  onReady?: () => void;
  /** Editor only: keep the framing fixed (no pan/zoom of the map itself). */
  frozen?: boolean;
}

const ROUTE_SRC = "mapsie-route";
const VISITED_SRC = "mapsie-visited";
const EMPTY: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: [] };

// One line layer per look, because dash patterns can't vary per feature.
const ROUTE_LAYERS: { id: string; dash: string; pattern?: number[]; overlay?: boolean }[] = [
  { id: "mapsie-route-solid", dash: "solid" },
  { id: "mapsie-route-dashed", dash: "dashed", pattern: [2.2, 1.6] },
  { id: "mapsie-route-dotted", dash: "dotted", pattern: [0.01, 2] },
  { id: "mapsie-route-rail", dash: "rail" },
  { id: "mapsie-route-rail-ties", dash: "rail", pattern: [1.2, 1.2], overlay: true },
];

declare global {
  interface Window {
    __MAPSIE_READY?: boolean;
    __MAPSIE_ERROR?: string;
    __MAPSIE_GLMAX?: number;
  }
}
/** Largest map canvas for print renders; the renderer can override it. */
const glMax = () => (typeof window !== "undefined" && window.__MAPSIE_GLMAX) || 7680;

/** Multiply-blending only works on light backgrounds. */
const isLight = (hex: string) => {
  const n = parseInt(hex.replace("#", "").slice(0, 6), 16);
  return 0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255) > 140;
};

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

function markerSvg(style: Design["markers"]["style"], fill: string, stroke: string) {
  if (style === "pin")
    return `<svg viewBox="0 0 24 32" width="100%" height="100%"><path d="M12 31C12 31 2 19.5 2 12a10 10 0 0 1 20 0c0 7.5-10 19-10 19z" fill="${fill}" stroke="${stroke}" stroke-width="2"/><circle cx="12" cy="12" r="4" fill="${stroke}"/></svg>`;
  if (style === "heart")
    return `<svg viewBox="0 0 24 22" width="100%" height="100%"><path d="M12 21s-9-5.6-9-12a5 5 0 0 1 9-3 5 5 0 0 1 9 3c0 6.4-9 12-9 12z" fill="${fill}" stroke="${stroke}" stroke-width="2"/></svg>`;
  return "";
}

export default function MapView(props: Props) {
  const { design, width, height, mapWidth, editable, print, selectedSticker, selectedLabel, fitRequest, handlers, onReady, filterPrefix = "mapsie", frozen = false, renderScale = 1 } = props;
  // Sharper map when the poster is magnified on screen (capped, as WebGL canvases have a size limit).
  const screenRatio = () => (typeof window === "undefined" ? 1 : (window.devicePixelRatio || 1) * Math.min(3, Math.max(1, renderScale)));
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<MLMap | null>(null);
  const markerFix = useRef<MutationObserver | null>(null);
  // Set once the map exists, so a "frame the trip" request made before then (a template opened
  // straight from a link) still happens.
  const [mapReady, setMapReady] = useState(false);
  const [noGl, setNoGl] = useState(false);
  const fitDone = useRef(0);
  const stopMarkers = useRef<Marker[]>([]);
  const stickerMarkers = useRef<Marker[]>([]);
  const modeMarkers = useRef<Marker[]>([]);
  const h = useRef(handlers);
  h.current = handlers;
  const latest = useRef(design);
  latest.current = design;
  const styleReady = useRef(false);
  const widthRef = useRef(width);
  widthRef.current = width;
  const u = width / 100;

  /** Run once the map exists (markers can be added before the style is loaded). */
  const whenMap = (run: (m: MLMap) => void) => {
    if (map.current) {
      run(map.current);
      return;
    }
    const t = setInterval(() => map.current && (clearInterval(t), run(map.current)), 50);
    return () => clearInterval(t);
  };

  // --- create the map once
  useEffect(() => {
    let cancelled = false;
    loadBaseStyle().then((base) => {
      if (cancelled || !el.current) return;
      const d = latest.current;
      // Keep the same framing if the editor is a different width from when the view was saved.
      const zoom = d.view.zoom + Math.log2(widthRef.current / d.view.refWidth);
      // Some phones and locked-down browsers can't run WebGL, which the map needs. Say so kindly
      // instead of showing a blank square (and an error).
      if (!print && !webglAvailable()) {
        setNoGl(true);
        return;
      }
      let m: MLMap;
      try {
        m = new maplibregl.Map({
        container: el.current,
        style: buildStyle(base, d.theme, { seaTiles: seaContourTiles(), origin: location.origin }),
        center: d.view.center,
        zoom,
        bearing: d.view.bearing,
        interactive: editable,
        attributionControl: false,
        dragRotate: false,
        pitchWithRotate: false,
        renderWorldCopies: true,
        fadeDuration: print ? 0 : 300,
        canvasContextAttributes: { preserveDrawingBuffer: !!print, antialias: true },
        ...(print ? {} : { pixelRatio: screenRatio() }),
        // In print mode the page runs at a very high pixel density. WebGL tops out
        // around 8192px, so the map is drawn at most that size and gently upscaled,
        // while text, stickers and markers (HTML) stay at full resolution.
        ...(print ? { maxCanvasSize: [glMax(), glMax()] as [number, number] } : {}),
        });
      } catch (e) {
        if (print) throw e;
        setNoGl(true);
        return;
      }
      if (print) {
        // Tell the renderer straight away if WebGL can't start, rather than hanging.
        m.on("error", (e) => {
          const msg = String((e as { error?: Error }).error?.message ?? e);
          if (/webgl/i.test(msg)) window.__MAPSIE_ERROR = msg;
        });
      }
      // Icons used by the map details (current arrows, ships), drawn on demand.
      m.on("styleimagemissing", (e) => {
        const img = detailIcon(e.id);
        if (img && !m.hasImage(e.id)) m.addImage(e.id, img, { sdf: true, pixelRatio: 2 });
        const pat = engravingPattern(e.id);
        if (pat && !m.hasImage(e.id)) m.addImage(e.id, pat, { pixelRatio: 2 });
      });
      if (editable) m.touchZoomRotate.disableRotation();
      // MapLibre positions markers with "rotateX(0deg) rotateZ(0deg)" even on a flat, unrotated map.
      // That 3D transform makes iPhones (Safari, and Chrome, which uses the same engine) draw each
      // marker once at a fixed resolution, so stickers, pins and transport icons stay blurry when
      // the poster is zoomed. Strip the no-op rotations so they're redrawn sharp at any zoom.
      if (!print) {
        const flat = /\s*rotate[XZ]\(-?0(?:\.0+)?deg\)/g;
        const fix = (el: HTMLElement) => {
          const t = el.style.transform;
          if (t && flat.test(t)) {
            flat.lastIndex = 0;
            el.style.transform = t.replace(flat, "");
          }
          flat.lastIndex = 0;
        };
        markerFix.current = new MutationObserver((list) => {
          for (const r of list) {
            const el = r.target as HTMLElement;
            if (el.classList?.contains("maplibregl-marker")) fix(el);
            r.addedNodes.forEach((n) => n instanceof HTMLElement && n.classList.contains("maplibregl-marker") && fix(n));
          }
        });
        markerFix.current.observe(m.getContainer(), { subtree: true, childList: true, attributes: true, attributeFilter: ["style"] });
      }
      map.current = m;
      setMapReady(true);
      (window as unknown as { __MAPSIE_MAP?: unknown }).__MAPSIE_MAP = m; // for render checks and debugging

      m.on("style.load", () => {
        styleReady.current = true;
        syncRoute();
        syncVisited();
      });
      m.on("moveend", () => {
        const c = m.getCenter();
        h.current?.onView?.({ center: [c.lng, c.lat], zoom: m.getZoom(), bearing: m.getBearing(), refWidth: widthRef.current });
        checkFrame();
      });
      m.on("click", (e) => {
        h.current?.onStickerSelect?.(null);
        h.current?.onLabelSelect?.(null);
        h.current?.onMapClick?.(e.lngLat.lng, e.lngLat.lat);
      });
      // For the editor's load-time stats: the map has drawn for the first time.
      if (editable) m.once("idle", () => ((window as unknown as { __MAPSIE_DRAWN?: boolean }).__MAPSIE_DRAWN = true));
      if (onReady) {
        m.once("idle", async () => {
          // the visited-countries layer loads asynchronously
          if (latest.current.visited.show) await loadCountries();
          await new Promise((r) => {
            m.once("idle", r);
            m.triggerRepaint();
          });
          await document.fonts.ready;
          onReady();
        });
      }
    });
    return () => {
      cancelled = true;
      markerFix.current?.disconnect();
      map.current?.remove();
      map.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // --- a different design was opened (an ad's example, a restored or shared map, a fresh start):
  // the map only reads the framing when it's created, so move it to the new design's framing.
  const shownId = useRef(design.id);
  useEffect(() => {
    if (shownId.current === design.id) return;
    shownId.current = design.id;
    whenMap((m) => {
      const v = latest.current.view;
      m.jumpTo({ center: v.center, zoom: v.zoom + Math.log2(widthRef.current / (v.refWidth || widthRef.current)), bearing: v.bearing });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [design.id]);

  // --- lock the framing: markers and labels stay editable, the map itself doesn't move
  useEffect(
    () =>
      whenMap((m) => {
        if (!editable) return;
        const hs = [m.dragPan, m.scrollZoom, m.touchZoomRotate, m.doubleClickZoom, m.keyboard, m.boxZoom];
        hs.forEach((x) => (frozen ? x.disable() : x.enable()));
        if (!frozen) m.touchZoomRotate.disableRotation();
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [frozen],
  );

  // --- restyle when the theme changes
  // The compass sits over the map (Poster), not in its style: moving it mustn't redraw the map.
  const themeKey = JSON.stringify({ ...design.theme, details: { ...design.theme.details, compassStyle: undefined, compassCorner: undefined, compassAt: undefined, compass: undefined } });
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    loadBaseStyle().then((base) => {
      styleReady.current = false;
      m.setStyle(buildStyle(base, design.theme, { seaTiles: seaContourTiles(), origin: location.origin }), { diff: false });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [themeKey]);

  // --- route lines
  function syncRoute() {
    const m = map.current;
    if (!m || !styleReady.current) return;
    const d = latest.current;
    const data = d.route.show ? routeGeoJSON(buildLegs(d.stops, d.route.curved), d.route.style) : EMPTY;
    const src = m.getSource(ROUTE_SRC) as maplibregl.GeoJSONSource | undefined;
    if (src) src.setData(data);
    else m.addSource(ROUTE_SRC, { type: "geojson", data });
    const lw = Math.max(1, (d.route.width * widthRef.current) / 100);
    for (const l of ROUTE_LAYERS) {
      if (!m.getLayer(l.id)) {
        m.addLayer({
          id: l.id,
          type: "line",
          source: ROUTE_SRC,
          filter: ["==", ["get", "dash"], l.dash],
          layout: { "line-cap": l.dash === "dotted" ? "round" : "butt", "line-join": "round" },
          paint: {},
        });
      }
      m.setPaintProperty(l.id, "line-color", l.overlay ? d.theme.colors.paper : d.theme.colors.accent);
      m.setPaintProperty(l.id, "line-width", l.dash === "rail" ? (l.overlay ? lw * 0.6 : lw * 1.6) : lw);
      if (l.pattern) m.setPaintProperty(l.id, "line-dasharray", l.pattern);
    }
  }
  const routeKey = JSON.stringify([design.stops.map((s) => [s.lng, s.lat, s.arriveBy, s.vehicle, s.pathFor, s.path?.length, s.iconScale, s.hideIcon, s.name]), design.route, design.theme.colors, width, frozen]);
  useEffect(() => {
    syncRoute();
     
  }, [routeKey]);

  // --- travel-mode icons halfway along each leg
  useEffect(
    () =>
      whenMap((mm) => {
        modeMarkers.current.forEach((mk) => mk.remove());
        modeMarkers.current = [];
        if (!design.route.show || !design.route.modeIcons) return;
        const c = design.theme.colors;
        modeMarkers.current = buildLegs(design.stops, design.route.curved).flatMap((leg, k) => {
          const to = design.stops[k + 1];
          if (to?.hideIcon) return [];
          const node = document.createElement("div");
          node.className = "mapsie-mode";
          const scale = Math.min(3, Math.max(0.3, (design.route.iconSize ?? 1) * (to?.iconScale ?? 1)));
          node.style.cssText = `--u:${u}px;--k:${scale};background:${c.paper};border-color:${c.accent}`;
          // In the editor, tap an icon to change that leg (mode, size, hide).
          // (still tappable with framing locked: locking only stops the map moving)
          if (editable && to) {
            node.style.pointerEvents = "auto";
            node.style.cursor = "pointer";
            node.title = `Leg to ${to.name}: tap to change`;
            node.addEventListener("click", (e) => {
              e.stopPropagation();
              h.current?.onLegSelect?.(to.id);
            });
          }
          const iconArt = getArtStyle(design.route.iconArt ?? "cartoon");
          const iconFx = !print ? emojiLayers(leg.vehicle, iconArt.id, c) : null;
          const iconFilter = iconArt.finish !== "none" ? ` style="filter:url(#${filterId(filterPrefix, iconArt.finish)})"` : "";
          node.innerHTML = iconFx ? `<span style="display:block;width:64%;height:64%">${layersHtml(iconFx)}</span>` : `<img src="${stickerSrc(leg.vehicle, iconArt.id)}" alt=""${iconFilter} />`;
          const a = leg.line[0];
          const b = leg.line[leg.line.length - 1];
          // Shrink the icon on shorter legs so it doesn't crowd the stops; only hide it when the
          // leg is too short to fit even a small one.
          const fit = () => {
            const pa = mm.project(a);
            const pb = mm.project(b);
            const len = Math.hypot(pa.x - pb.x, pa.y - pb.y);
            node.style.setProperty("--s", String(Math.max(0.55, Math.min(1, len / (u * 13)))));
            node.style.visibility = len > u * 6.5 ? "visible" : "hidden";
          };
          fit();
          mm.on("zoom", fit);
          const mk = new maplibregl.Marker({ element: node, anchor: "center" }).setLngLat(leg.mid).addTo(mm);
          const remove = mk.remove.bind(mk);
          mk.remove = () => (mm.off("zoom", fit), remove());
          return [mk];
        });
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [routeKey],
  );

  // Keep the map sharp as the poster is scaled to fit the screen or zoomed into.
  useEffect(() => {
    const m = map.current;
    if (!m || print) return;
    const want = screenRatio();
    if (Math.abs(m.getPixelRatio() - want) > 0.05) m.setPixelRatio(want);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [renderScale]);

  // --- visited countries
  function syncVisited() {
    const m = map.current;
    if (!m || !styleReady.current) return;
    const d = latest.current;
    const apply = (data: GeoJSON.FeatureCollection) => {
      if (!map.current || !styleReady.current) return;
      const src = m.getSource(VISITED_SRC) as maplibregl.GeoJSONSource | undefined;
      if (src) src.setData(data);
      else m.addSource(VISITED_SRC, { type: "geojson", data });
      if (!m.getLayer(VISITED_SRC)) {
        // Below the water layer, so the sea crisply trims the country shapes.
        m.addLayer({ id: VISITED_SRC, type: "fill", source: VISITED_SRC, paint: {} }, m.getLayer("water") ? "water" : undefined);
      }
      const base = d.visited.color ?? d.theme.colors.accent;
      const pal = visitedPalette(base, lookOf(d.theme), WASH_COLOURS);
      m.setPaintProperty(VISITED_SRC, "fill-color", d.visited.multi === false ? base : (["match", ["%", ["get", "ci"], pal.length], ...pal.flatMap((col, i) => [i, col]), base] as never));
      m.setPaintProperty(VISITED_SRC, "fill-opacity", d.visited.opacity);
    };
    if (!d.visited.show) return apply(EMPTY);
    loadCountries().then((all) => apply(visitedCountries(all, latest.current.stops)));
  }
  const visitedKey = JSON.stringify([design.visited, design.stops.map((s) => [s.lng, s.lat]), design.theme.colors.accent, design.theme.presetId]);
  useEffect(() => {
    syncVisited();
     
  }, [visitedKey]);

  // --- stop markers (HTML, so they can use any font and stay crisp in print)
  const stopsKey = JSON.stringify([design.stops.map(({ path: _p, ...s }) => s), design.markers, design.theme.colors, design.theme.presetId, design.font, design.text, width, editable, selectedLabel]); // eslint-disable-line @typescript-eslint/no-unused-vars
  useEffect(
    () =>
      whenMap((mm) => {
        stopMarkers.current.forEach((mk) => mk.remove());
        const c = design.theme.colors;
        const style = design.markers.style;
        const tx = design.text ?? DEFAULT_TEXT;
        const labelFont = tx.labelFont === "title" || !tx.labelFont ? design.font : tx.labelFont;
        stopMarkers.current = design.stops.map((s: Stop, i) => {
          const node = document.createElement("div");
          node.className = `mapsie-stop is-${style === "sticker" && !s.marker ? "pin" : style}`;
          node.style.setProperty("--u", `${u * design.markers.size * (s.markerScale ?? 1)}px`);
          if (editable) {
            node.title = "Drag to move this stop · tap to resize it";
            // A tap (not a drag) selects the stop so its pin and label can be resized.
            node.addEventListener("click", (e) => {
              e.stopPropagation();
              h.current?.onLabelSelect?.(s.id);
            });
          }
          const icon =
            style === "number"
              ? `<div class="mapsie-stop-dot" style="background:${c.accent};color:${c.paper};border-color:${c.paper}">${design.markers.size * (s.markerScale ?? 1) > TINY_PIN ? i + 1 : ""}</div>`
              : style === "dot"
                ? `<div class="mapsie-stop-dot" style="background:${c.accent};border-color:${c.paper}"></div>`
                : style === "sticker" && s.marker
                  ? stopStickerHtml(s.marker)
                  : `<div class="mapsie-stop-icon">${markerSvg(style === "sticker" ? "pin" : style, c.accent, c.paper)}</div>`;
          const dateText = design.markers.showDates ? stopDateText(s, design.markers.dateFormat, tripStart(design.stops)) : "";
          const date = dateText ? `<small>${esc(dateText)}</small>` : "";
          const label = s.showLabel
            ? `<div class="mapsie-stop-label" style="color:${c.ink};background:${c.paper};font-family:${fontCss(labelFont)};font-weight:${fontBold(labelFont)};text-transform:${tx.labelCase === "upper" ? "uppercase" : tx.labelCase === "lower" ? "lowercase" : "none"};${tx.labelItalic ? "font-style:italic;" : ""}">${esc(s.name)}${date}</div>`
            : "";
          node.innerHTML = icon + label;
          const labelEl = node.querySelector<HTMLElement>(".mapsie-stop-label");
          if (labelEl) setupLabel(labelEl, s);
          const mk = new maplibregl.Marker({ element: node, draggable: editable, anchor: style === "pin" || (style === "sticker" && !s.marker) ? "bottom" : "center" })
            .setLngLat([s.lng, s.lat])
            .addTo(mm);
          mk.on("dragend", () => {
            const p = mk.getLngLat();
            h.current?.onStopMove?.(s.id, p.lng, p.lat);
          });
          return mk;
        });
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [stopsKey],
  );

  /** A sticker or Mapsie Original used as a stop's marker. */
  function stopStickerHtml(m: NonNullable<Stop["marker"]>) {
    const src =
      m.kind === "original"
        ? originalSrc(m.name, m.origStyle ?? "papercut", resolvePalette(m.palette ?? "auto", design.theme.presetId, m.origStyle ?? "papercut"))
        : stickerSrc(m.name, m.art);
    const art = m.kind === "sticker" ? getArtStyle(m.art) : null;
    const vintage = print && m.kind === "original" ? originalFinish(m.origStyle) : null;
    if (vintage) {
      const svg = vintageSvg(m.name, m.origStyle!, `${filterPrefix}-vintage-${vintage}`, 100, resolvePalette(m.palette ?? "auto", design.theme.presetId, m.origStyle!));
      if (svg) return `<div class="mapsie-stop-sticker">${svg.replace('width="100" height="100"', 'width="100%" height="100%"')}</div>`;
    }
    if (!print && m.kind === "original" && m.origStyle === "handcoloured")
      return `<div class="mapsie-stop-sticker">${layersHtml(originalLayers(m.name, "handcoloured", resolvePalette(m.palette ?? "auto", design.theme.presetId, "handcoloured"))!)}</div>`;
    // Screens: emoji styles as layers (sharp on iPhones); print keeps the live filters.
    const fxl = !print && m.kind === "sticker" ? emojiLayers(m.name, m.art, design.theme.colors) : null;
    if (fxl) return `<div class="mapsie-stop-sticker" style="${art?.blend && isLight(design.theme.colors.land) ? `mix-blend-mode:${art.blend};` : ""}">${layersHtml(fxl)}</div>`;
    const finish = art && art.finish !== "none" ? art.finish : null;
    const filter = finish ? `filter:url(#${filterId(filterPrefix, finish)});` : "";
    return `<img class="mapsie-stop-sticker" src="${src}" alt="" draggable="false" style="${filter}${art?.blend ? `mix-blend-mode:${art.blend};` : ""}">`;
  }

  /**
   * A stop's label: its own size and offset from the pin. In the editor it can be
   * selected, dragged (without moving the stop) and resized from its corner.
   */
  function setupLabel(el: HTMLElement, s: Stop) {
    const scale = design.markers.labelSize * (s.labelScale ?? 1);
    const [dx, dy] = s.labelOffset ?? [0, 0];
    el.style.setProperty("--u", `${u * scale}px`);
    // A thin leader line back to the pin when the label has been moved away from it.
    const stop = el.parentElement!;
    const leader = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    leader.setAttribute("class", "mapsie-leader");
    const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
    line.setAttribute("stroke", design.theme.colors.ink);
    line.setAttribute("stroke-width", String(Math.max(1, u * 0.18)));
    line.setAttribute("stroke-linecap", "round");
    leader.appendChild(line);
    stop.insertBefore(leader, stop.firstChild);
    const place = (ox: number, oy: number) => {
      el.style.transform = `translate(${ox * u}px, calc(-50% + ${oy * u}px))`;
      const far = Math.hypot(ox, oy) > 4;
      leader.style.display = far ? "block" : "none";
      if (!far) return;
      // From the pin centre to the nearest point of the label (measured unrotated).
      const cx = stop.offsetWidth / 2, cy = stop.offsetHeight / 2;
      const lx = el.offsetLeft + ox * u, ly = el.offsetTop + oy * u - el.offsetHeight / 2;
      const tx = Math.min(Math.max(cx, lx), lx + el.offsetWidth);
      const ty = Math.min(Math.max(cy, ly), ly + el.offsetHeight);
      // Round markers (numbers, dots): start at the edge of the circle, not its centre.
      let sx = cx, sy = cy;
      const round = design.markers.style === "number" || design.markers.style === "dot";
      const dist = Math.hypot(tx - cx, ty - cy);
      if (round && dist > 0) {
        const r = Math.min(stop.offsetWidth, stop.offsetHeight) / 2 + u * 0.35;
        sx = cx + ((tx - cx) / dist) * r;
        sy = cy + ((ty - cy) / dist) * r;
        if (dist <= r) leader.style.display = "none";
      }
      // A name sitting right beside its pin doesn't need a line.
      if (Math.hypot(tx - sx, ty - sy) < u * 1.5) leader.style.display = "none";
      line.setAttribute("x1", String(sx));
      line.setAttribute("y1", String(sy));
      line.setAttribute("x2", String(tx));
      line.setAttribute("y2", String(ty));
    };
    requestAnimationFrame(() => place(dx, dy));
    if (!editable) return;
    el.classList.add("is-editable");
    el.title = "Drag to move the label · corner handle to resize";
    const selected = s.id === selectedLabel;
    if (selected) el.classList.add("is-selected");
    // Keep the map and the stop's own drag out of it.
    for (const ev of ["mousedown", "touchstart", "click", "dblclick"]) el.addEventListener(ev, (e) => e.stopPropagation(), { passive: true });

    el.addEventListener("pointerdown", (e) => {
      if ((e.target as HTMLElement).classList.contains("mapsie-handle")) return;
      e.preventDefault();
      el.setPointerCapture(e.pointerId);
      const x0 = e.clientX, y0 = e.clientY;
      // The editor can zoom the whole poster with a CSS transform; undo that here.
      const k = el.getBoundingClientRect().width / (el.offsetWidth || 1) || 1;
      let moved = false, ox = dx, oy = dy;
      const move = (ev: PointerEvent) => {
        const mx = (ev.clientX - x0) / u / k, my = (ev.clientY - y0) / u / k;
        if (!moved && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 3) return;
        moved = true;
        ox = Math.round((dx + mx) * 10) / 10;
        oy = Math.round((dy + my) * 10) / 10;
        place(ox, oy);
      };
      const up = () => {
        el.removeEventListener("pointermove", move);
        el.removeEventListener("pointerup", up);
        if (moved) h.current?.onLabelChange?.(s.id, { labelOffset: [ox, oy] });
        h.current?.onLabelSelect?.(s.id);
      };
      el.addEventListener("pointermove", move);
      el.addEventListener("pointerup", up);
    });

    if (!selected) return;
    const handle = document.createElement("div");
    handle.className = "mapsie-handle is-resize";
    handle.title = "Drag to resize";
    el.appendChild(handle);
    handle.addEventListener("pointerdown", (e) => {
      e.stopPropagation();
      e.preventDefault();
      handle.setPointerCapture(e.pointerId);
      const r = el.getBoundingClientRect();
      const x0 = r.left, y0 = r.top + r.height / 2;
      const d0 = Math.hypot(e.clientX - x0, e.clientY - y0) || 1;
      const base = s.labelScale ?? 1;
      let next = base;
      const move = (ev: PointerEvent) => {
        next = Math.max(0.4, Math.min(4, base * (Math.hypot(ev.clientX - x0, ev.clientY - y0) / d0)));
        el.style.setProperty("--u", `${u * design.markers.labelSize * next}px`);
      };
      const up = () => {
        handle.removeEventListener("pointermove", move);
        handle.removeEventListener("pointerup", up);
        h.current?.onLabelChange?.(s.id, { labelScale: Math.round(next * 100) / 100 });
      };
      handle.addEventListener("pointermove", move);
      handle.addEventListener("pointerup", up);
    });
  }

  // --- stickers, photos and text notes, pinned to a place on the map
  const stickersKey = JSON.stringify([design.stickers, selectedSticker, width, editable, design.theme.colors.land, design.theme.presetId]);
  useEffect(
    () =>
      whenMap((mm) => {
        stickerMarkers.current.forEach((mk) => mk.remove());
        stickerMarkers.current = design.stickers.map((st: Sticker) => {
          const selected = st.id === selectedSticker && editable;
          const node = document.createElement("div");
          const art = st.kind === "sticker" ? getArtStyle(st.art) : null;
          node.className = `mapsie-sticker is-${st.kind}` + (selected ? " is-selected" : "") + (art?.blend && isLight(design.theme.colors.land) ? " is-multiply" : "");
          const px = st.size * u;
          let inner: HTMLElement;
          if (st.kind === "text") {
            inner = document.createElement("div");
            inner.className = "mapsie-note";
            const fx = textEffect(st, design.theme.colors.ink);
            inner.style.cssText = `font-family:${fontCss(st.font ?? "caveat")};font-weight:${fontBold(st.font ?? "caveat")};color:${st.color ?? design.theme.colors.ink};font-size:${px}px;${st.curve ? "" : fx.css}`;
            if (st.curve) curvedText(inner, (st.text || "Your note").replace(/\s*\n\s*/g, " "), st.curve, st.font ?? "caveat", fx);
            else inner.textContent = st.text || "Your note";
          } else if (st.kind === "photo") {
            // The customer's own photo, with its chosen shape, border and colour style.
            const photo = buildPhoto(st, px);
            node.style.width = `${px}px`;
            node.style.height = `${photo.height}px`;
            inner = photo.el;
            if (print) {
              // Photos are fetched by link (/api/photos): the print waits until each is in.
              const w = window as unknown as { __MAPSIE_WAIT?: Promise<unknown>[] };
              const img = inner.querySelector("img");
              if (img) (w.__MAPSIE_WAIT ??= []).push(img.decode().catch(() => {}));
            }
          } else if (print && st.kind === "original" && st.name && originalFinish(st.origStyle)) {
            // Print: vintage styles (engraved, hand-coloured) drawn live on the vector art in a large frame
            // (screens use finished images), so they're sharp and keep their hatching at print resolution.
            node.style.width = `${px}px`;
            node.style.height = `${px}px`;
            inner = document.createElement("div");
            const pal = resolvePalette(st.palette ?? "auto", design.theme.presetId, st.origStyle!);
            inner.innerHTML = vintageSvg(st.name, st.origStyle!, `${filterPrefix}-vintage-${originalFinish(st.origStyle)}`, px, pal) ?? "";
            const w = window as unknown as { __MAPSIE_WAIT?: Promise<unknown>[] };
            const pre = new Image();
            pre.src = vintageSource(st.name, st.origStyle!, pal) ?? "";
            (w.__MAPSIE_WAIT ??= []).push(pre.decode().catch(() => {}));
          } else if (print && st.kind === "original" && st.name && st.origStyle === "watercolour") {
            // Print: the watercolour drawn from the vector art at the print's own resolution (screens use
            // a finished 640px image), so big watercolour stickers on big prints stay sharp.
            node.style.width = `${px}px`;
            node.style.height = `${px}px`;
            const have = getOriginal(st.name)?.papercut ?? [];
            const base = originalSrc(st.name, "papercut", WATERCOLOUR_BASES.find((p) => have.includes(p)) ?? "golden");
            inner = document.createElement("div");
            inner.innerHTML = watercolourSvg(base, `wc-${st.id}`, px);
            const w = window as unknown as { __MAPSIE_WAIT?: Promise<unknown>[] };
            const pre = new Image();
            pre.src = base;
            (w.__MAPSIE_WAIT ??= []).push(pre.decode().catch(() => {}));
          } else if (!print && st.kind === "original" && st.name && st.origStyle === "handcoloured") {
            // Screens: hand-coloured as layers in its colourway (sharp on iPhones).
            node.style.width = `${px}px`;
            node.style.height = `${px}px`;
            inner = document.createElement("div");
            inner.style.cssText = "width:100%;height:100%";
            inner.innerHTML = layersHtml(originalLayers(st.name, "handcoloured", resolvePalette(st.palette ?? "auto", design.theme.presetId, "handcoloured"))!);
          } else if (!print && st.kind === "sticker" && st.name && emojiLayers(st.name, st.art, design.theme.colors)) {
            // Screens: a styled emoji sticker as layers, sharp on iPhones (print keeps the live filters).
            node.style.width = `${px}px`;
            node.style.height = `${px}px`;
            inner = document.createElement("div");
            inner.style.cssText = "width:100%;height:100%";
            inner.innerHTML = layersHtml(emojiLayers(st.name, st.art, design.theme.colors)!);
          } else {
            node.style.width = `${px}px`;
            node.style.height = `${px}px`;
            const img = document.createElement("img");
            img.src =
              st.kind === "original" && st.name
                ? originalSrc(st.name, st.origStyle ?? "papercut", resolvePalette(st.palette ?? "auto", design.theme.presetId, st.origStyle ?? "papercut"))
                : st.kind === "sticker" && st.name
                  ? stickerSrc(st.name, st.art)
                  : st.src;
            const finish = art && art.finish !== "none" ? art.finish : null;
            if (finish) img.style.filter = `url(#${filterId(filterPrefix, finish)})`;
            img.draggable = false;
            img.alt = "";
            inner = img;
          }
          inner.style.transform = `rotate(${st.rotation}deg)`;
          node.appendChild(inner);
          node.addEventListener("click", (e) => {
            e.stopPropagation();
            h.current?.onStickerSelect?.(st.id);
          });
          if (selected) addHandles(node, inner, st);
          const mk = new maplibregl.Marker({ element: node, draggable: editable, anchor: "center" }).setLngLat([st.lng, st.lat]).addTo(mm);
          mk.on("dragstart", () => h.current?.onStickerSelect?.(st.id));
          mk.on("dragend", () => {
            const p = mk.getLngLat();
            h.current?.onStickerMove?.(st.id, p.lng, p.lat);
          });
          return mk;
        });
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [stickersKey],
  );

  /** Corner handle to resize, top handle to rotate. Updates live, saves on release. */
  function addHandles(node: HTMLElement, inner: HTMLElement, st: Sticker) {
    const make = (cls: string, mode: "size" | "rotate") => {
      const hd = document.createElement("div");
      hd.className = `mapsie-handle ${cls}`;
      const start = (e: PointerEvent) => {
        e.stopPropagation();
        e.preventDefault();
        const r = node.getBoundingClientRect();
        const cx = r.left + r.width / 2;
        const cy = r.top + r.height / 2;
        const d0 = Math.hypot(e.clientX - cx, e.clientY - cy) || 1;
        const a0 = Math.atan2(e.clientY - cy, e.clientX - cx);
        let size = st.size;
        let rotation = st.rotation;
        const move = (ev: PointerEvent) => {
          if (mode === "size") {
            size = Math.max(0.8, Math.min(60, (st.size * Math.hypot(ev.clientX - cx, ev.clientY - cy)) / d0));
            const px = size * (widthRef.current / 100);
            if (st.kind === "text") inner.style.fontSize = `${px}px`;
            else {
              node.style.width = `${px}px`;
              node.style.height = `${px}px`;
            }
          } else {
            rotation = Math.round(st.rotation + ((Math.atan2(ev.clientY - cy, ev.clientX - cx) - a0) * 180) / Math.PI);
            if (!ev.shiftKey) rotation = Math.round(rotation / 5) * 5;
            inner.style.transform = `rotate(${rotation}deg)`;
          }
        };
        const up = () => {
          window.removeEventListener("pointermove", move);
          window.removeEventListener("pointerup", up);
          h.current?.onStickerChange?.(st.id, mode === "size" ? { size } : { rotation });
        };
        window.addEventListener("pointermove", move);
        window.addEventListener("pointerup", up);
      };
      hd.addEventListener("pointerdown", start);
      // keep the marker's own drag from starting
      hd.addEventListener("mousedown", (e) => e.stopPropagation());
      hd.addEventListener("touchstart", (e) => e.stopPropagation(), { passive: true });
      node.appendChild(hd);
    };
    make("is-resize", "size");
    make("is-rotate", "rotate");
  }

  // --- keep the canvas sized to its box
  useEffect(() => {
    map.current?.resize();
  }, [mapWidth, height]);

  // --- tell the editor which stops (if any) are outside what will be printed
  const checkFrame = () => {
    const m = map.current;
    if (!m || !h.current?.onOffFrame) return;
    const el = m.getContainer();
    const w = el.clientWidth;
    const ht = el.clientHeight;
    if (!w || !ht) return;
    const off = latest.current.stops.filter((s) => {
      const p = m.project([s.lng, s.lat]);
      return p.x < 0 || p.y < 0 || p.x > w || p.y > ht;
    });
    // "Loose": the whole trip sits in a small part of the map, so fitting would zoom in on it.
    const pts = latest.current.stops.map((s) => m.project([s.lng, s.lat]));
    const xs = pts.map((p) => p.x);
    const ys = pts.map((p) => p.y);
    const loose = pts.length >= 2 && !off.length && Math.max(...xs) - Math.min(...xs) < w * 0.45 && Math.max(...ys) - Math.min(...ys) < ht * 0.45;
    h.current.onOffFrame(off.map((s) => s.name), loose);
  };
  useEffect(() => {
    // About to frame the trip (a new place was just added): the check runs when that move ends,
    // so the "off the printed map" warning doesn't flash up for a place the map is flying to.
    if (fitRequest && fitDone.current !== fitRequest && map.current) return;
    checkFrame();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [design.stops, mapWidth, height, mapReady]);

  // --- frame all the stops
  useEffect(() => {
    const m = map.current;
    if (!m || !fitRequest || fitDone.current === fitRequest) return;
    fitDone.current = fitRequest;
    const stops = latest.current.stops;
    const b = stopsBounds(stops);
    if (!b) return;
    if (stops.length === 1) m.flyTo({ center: [stops[0].lng, stops[0].lat], zoom: Math.max(m.getZoom(), 5) });
    else m.fitBounds(b, { padding: Math.min(mapWidth, height) * 0.16, maxZoom: 10, duration: 900 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitRequest, mapReady]);

  if (noGl)
    return (
      <div style={{ width: mapWidth, height, background: design.theme.colors.water }} className="grid place-items-center p-6 text-center">
        <div className="max-w-xs rounded-2xl bg-white/95 p-4 shadow-lg text-sm" style={{ color: "#1f2430" }}>
          <div className="text-2xl">🗺️</div>
          <div className="mt-1 font-extrabold">This browser can&apos;t show the map</div>
          <p className="mt-1 text-ink/70">
            It needs graphics features this browser has switched off. Try opening mapsie.shop in Chrome or Safari, updating your browser, or turning on
            &ldquo;hardware acceleration&rdquo; in its settings. In an app like Facebook or Instagram, tap ⋯ and choose &ldquo;Open in browser&rdquo;.
          </p>
        </div>
      </div>
    );

  return (
    <div
      ref={el}
      style={{ width: mapWidth, height }}
      onDragOver={(e) => editable && e.preventDefault()}
      onDrop={(e) => {
        const src = e.dataTransfer.getData("text/mapsie-sticker");
        const m = map.current;
        if (!src || !m || !el.current) return;
        e.preventDefault();
        const r = el.current.getBoundingClientRect();
        // the poster may be scaled to fit the screen: convert to the map's own pixels
        const k = r.width / (el.current.offsetWidth || 1) || 1;
        const p = m.unproject([(e.clientX - r.left) / k, (e.clientY - r.top) / k]);
        h.current?.onDropSticker?.(src, p.lng, p.lat);
      }}
    />
  );
}

/**
 * Fill patterns for the engraved (Heritage) style, in its sepia ink: fine diagonal
 * hatching for buildings, and a stipple of dots and tree tufts for parks and woods.
 */
function engravingPattern(id: string): ImageData | null {
  if (id === "mapsie-wash") return washTexture();
  if (id !== "mapsie-hatch" && id !== "mapsie-stipple") return null;
  const size = id === "mapsie-hatch" ? 12 : 40;
  const cv = document.createElement("canvas");
  cv.width = cv.height = size;
  const g = cv.getContext("2d")!;
  g.strokeStyle = g.fillStyle = "rgba(91, 70, 48, 0.85)";
  if (id === "mapsie-hatch") {
    // 45° lines that join up across tiles.
    g.lineWidth = 1.1;
    g.beginPath();
    for (let o = -size; o <= size; o += 6) {
      g.moveTo(o, size);
      g.lineTo(o + size, 0);
    }
    g.stroke();
  } else {
    // Scattered dots with a few little tree tufts (a fixed pattern, so tiles match).
    const dots = [[4, 6], [17, 3], [30, 9], [9, 19], [24, 17], [36, 24], [5, 31], [19, 33], [31, 36], [13, 11], [27, 27]];
    for (const [x, y] of dots) {
      g.beginPath();
      g.arc(x, y, 0.9, 0, Math.PI * 2);
      g.fill();
    }
    g.lineWidth = 1;
    for (const [x, y] of [[11, 26], [32, 15]]) {
      g.beginPath();
      g.arc(x, y, 2.6, Math.PI * 0.9, Math.PI * 2.1);
      g.stroke();
      g.beginPath();
      g.moveTo(x, y + 1);
      g.lineTo(x, y + 4.5);
      g.stroke();
    }
  }
  return g.getImageData(0, 0, size, size);
}

/**
 * Watercolour texture: soft light and dark blotches (neutral, so it works over any
 * colour) that tile seamlessly, laid over washes to give the uneven look of paint.
 */
function washTexture(): ImageData {
  const size = 256;
  const cv = document.createElement("canvas");
  cv.width = cv.height = size;
  const g = cv.getContext("2d")!;
  // A fixed pseudo-random sequence, so every tile and every render match.
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  // Granulation: fine pigment specks that settle in the paper's grain.
  for (let i = 0; i < 1400; i++) {
    const x = rnd() * size, y = rnd() * size;
    g.fillStyle = rnd() < 0.35 ? "rgba(60,45,30,0.06)" : "rgba(255,255,255,0.2)";
    g.fillRect(x, y, 1 + rnd() * 1.5, 1 + rnd() * 1.5);
  }
  // Blooms: soft lighter and darker patches where the paint dried unevenly.
  for (let i = 0; i < 28; i++) {
    const x = rnd() * size, y = rnd() * size, r = 40 + rnd() * 80;
    const light = rnd() < 0.7;
    // Draw each blotch at all 9 tile offsets so the edges wrap.
    for (const dx of [-size, 0, size]) for (const dy of [-size, 0, size]) {
      const grad = g.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, r);
      grad.addColorStop(0, light ? "rgba(255,255,255,0.34)" : "rgba(60,45,30,0.07)");
      grad.addColorStop(1, "rgba(0,0,0,0)");
      g.fillStyle = grad;
      g.beginPath();
      g.arc(x + dx, y + dy, r, 0, Math.PI * 2);
      g.fill();
    }
  }
  return g.getImageData(0, 0, size, size);
}

/** Small single-colour icons (tinted by the style) for current arrows and shipping lanes. */
function detailIcon(id: string): ImageData | null {
  if (id !== "mapsie-arrow" && id !== "mapsie-ship") return null;
  const size = 48;
  const cv = document.createElement("canvas");
  cv.width = cv.height = size;
  const g = cv.getContext("2d")!;
  g.fillStyle = "#000";
  g.beginPath();
  if (id === "mapsie-arrow") {
    // A chevron pointing along the line (to the right).
    g.moveTo(14, 10);
    g.lineTo(38, 24);
    g.lineTo(14, 38);
    g.lineTo(20, 24);
  } else {
    // A little ship: hull and sail.
    g.moveTo(6, 30);
    g.lineTo(42, 30);
    g.lineTo(35, 39);
    g.lineTo(13, 39);
    g.closePath();
    g.moveTo(24, 6);
    g.lineTo(24, 27);
    g.lineTo(37, 27);
    g.closePath();
    g.moveTo(22, 11);
    g.lineTo(22, 27);
    g.lineTo(12, 27);
  }
  g.closePath();
  g.fill();
  return g.getImageData(0, 0, size, size);
}

/**
 * Word-art style curved text: the text sits on an arc whose bend follows `curve`
 * (100 = a half-circle arch, -100 = a half-circle smile). The SVG is sized in em,
 * so resizing the sticker (which changes the font size) scales it with the text.
 */
function curvedText(host: HTMLElement, text: string, curve: number, font: FontId, fx: ReturnType<typeof textEffect>) {
  const NS = "http://www.w3.org/2000/svg";
  const fs = 100; // work in a 100-unit em, then size the SVG in em
  // Canvas can't read CSS variables, so swap var(--f-x) for the real family name.
  const root = getComputedStyle(document.documentElement);
  const family = fontCss(font).replace(/var\((--[\w-]+)\)/g, (_, v) => root.getPropertyValue(v).trim() || "serif");
  const spec = `${fontBold(font)} ${fs}px ${family}`;
  const measure = () => {
    const c = document.createElement("canvas").getContext("2d")!;
    c.font = spec;
    return Math.max(fs, c.measureText(text).width);
  };
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("overflow", "visible");
  svg.style.display = "block";
  const path = document.createElementNS(NS, "path");
  const id = `curve-${Math.random().toString(36).slice(2)}`;
  path.setAttribute("id", id);
  path.setAttribute("fill", "none");
  const t = document.createElementNS(NS, "text");
  t.setAttribute("text-anchor", "middle");
  t.setAttribute("font-size", String(fs));
  t.setAttribute("fill", "currentColor");
  // the chosen effect: an outline/halo/label is a stroke behind the letters, shadows and glows are filters
  if (fx.svgStroke) {
    t.setAttribute("stroke", fx.svgStroke.color);
    t.setAttribute("stroke-width", String(fs * fx.svgStroke.width));
    t.setAttribute("stroke-linejoin", "round");
    t.setAttribute("stroke-linecap", "round");
    t.setAttribute("paint-order", "stroke");
  }
  if (fx.svgFilter) svg.style.filter = fx.svgFilter;
  const tp = document.createElementNS(NS, "textPath");
  tp.setAttribute("href", `#${id}`);
  tp.setAttribute("startOffset", "50%");
  tp.textContent = text;
  t.appendChild(tp);
  const defs = document.createElementNS(NS, "defs");
  defs.appendChild(path);
  svg.append(defs, t);
  host.appendChild(svg);

  const layout = () => {
    const L = measure() * 1.04;
    const theta = (Math.min(100, Math.abs(curve)) / 100) * Math.PI; // total angle of the arc
    const R = L / theta;
    const h = theta / 2;
    const halfW = R * Math.sin(h);
    const sag = R * (1 - Math.cos(h));
    const up = curve > 0; // arch: middle highest
    // Extend the path a little past the text so long words never fall off the ends.
    const ext = Math.min(Math.PI - h, 0.35);
    const a0 = -(h + ext), a1 = h + ext;
    const pt = (a: number) => (up ? [R * Math.sin(a), R * (1 - Math.cos(a))] : [R * Math.sin(a), sag - R * (1 - Math.cos(a))]);
    const [x0, y0] = pt(a0), [x1, y1] = pt(a1);
    const large = a1 - a0 > Math.PI ? 1 : 0;
    path.setAttribute("d", `M${x0} ${y0} A${R} ${R} 0 ${large} ${up ? 1 : 0} ${x1} ${y1}`);
    const pad = fs * 0.15;
    const top = -fs * 0.85 - pad, bottom = sag + fs * 0.3 + pad;
    const left = -halfW - fs * 0.4, width = halfW * 2 + fs * 0.8;
    svg.setAttribute("viewBox", `${left} ${top} ${width} ${bottom - top}`);
    svg.style.width = `${width / fs}em`;
    svg.style.height = `${(bottom - top) / fs}em`;
  };
  layout();
  // Re-measure once the font has loaded (the first pass may use a fallback font's widths).
  document.fonts?.load(spec).then(layout).catch(() => {});
}

/**
 * The look around a text sticker's letters. Returns CSS for straight text and the
 * equivalent stroke/filter for curved (SVG) text, so both look the same.
 */
function textEffect(st: Sticker, ink: string) {
  const kind = st.effect ?? "glow";
  const k = Math.max(0.25, Math.min(3, st.effectSize ?? 1));
  const col = st.effectColor ?? (kind === "shadow" ? "#000000" : kind === "neon" ? (st.color ?? "#ff6b4a") : kind === "label" ? "#ffffff" : "#ffffff");
  const rgba = (hex: string, a: number) => {
    const h = hex.replace("#", "");
    const n = parseInt(h.length === 3 ? h.replace(/(.)/g, "$1$1") : h, 16);
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
  };
  switch (kind) {
    case "none":
      return { css: "", svgStroke: null as null | { color: string; width: number }, svgFilter: "" };
    case "outline":
      return {
        css: `-webkit-text-stroke:${0.09 * k}em ${col};paint-order:stroke fill;`,
        svgStroke: { color: col, width: 0.18 * k },
        svgFilter: "",
      };
    case "shadow": {
      const sh = `${0.05 * k}em ${0.07 * k}em ${0.06 * k}em ${rgba(col, 0.45)}`;
      return { css: `text-shadow:${sh};`, svgStroke: null, svgFilter: `drop-shadow(${sh})` };
    }
    case "neon": {
      const g = `0 0 ${0.08 * k}em ${rgba(col, 0.9)}, 0 0 ${0.25 * k}em ${rgba(col, 0.7)}, 0 0 ${0.5 * k}em ${rgba(col, 0.5)}`;
      return { css: `text-shadow:${g};`, svgStroke: null, svgFilter: `drop-shadow(0 0 ${0.12 * k}em ${rgba(col, 0.9)}) drop-shadow(0 0 ${0.35 * k}em ${rgba(col, 0.6)})` };
    }
    case "label":
      // A solid tag behind the text (on curved text: a fat rounded stroke, like a sticker).
      return {
        css: `background:${col};padding:${0.12 * k}em ${0.4 * k}em;border-radius:${0.35 * k}em;box-shadow:0 0.06em 0.18em rgba(0,0,0,0.18);`,
        svgStroke: { color: col, width: 0.42 * k },
        svgFilter: "drop-shadow(0 0.05em 0.08em rgba(0,0,0,0.18))",
      };
    default: {
      // glow: the original soft halo (white unless another colour is chosen)
      const g = `0 0 ${0.12 * k}em ${rgba(col, 0.85)}, 0 0 ${0.35 * k}em ${rgba(col, 0.6)}`;
      return { css: `text-shadow:${g};`, svgStroke: { color: rgba(col, 0.8), width: 0.08 * k }, svgFilter: "" };
    }
  }
}

/** Can this browser draw the map at all? (WebGL, which MapLibre needs.) */
function webglAvailable() {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    return false;
  }
}
