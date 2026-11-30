#!/usr/bin/env python3
"""
Extra Mapsie Originals styles, made from the existing artwork as plain SVG (no filters, so they're
sharp on every screen and in print):

  gold.svg    the line drawing, lines in a gold-foil gradient on cream
  neon.svg    the line drawing as glowing neon on a dark disc (the glow is layered translucent lines)
  retro.svg   the papercut art in three print inks: cream, coral and navy
  diecut.svg  the papercut art (natural colours where available) with a thick white cut edge and shadow

    python3 scripts/build/originals-styles.py public/stickers/originals
Watercolour is rendered separately (scripts/build/originals-watercolour.mjs).
"""
import copy
import re
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

SVG = "http://www.w3.org/2000/svg"
ET.register_namespace("", SVG)
Q = lambda t: f"{{{SVG}}}{t}"
HEX = re.compile(r"#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b")


def recolour(root: ET.Element, fn) -> None:
    """Apply fn(colour) -> colour to every fill/stroke/stop-color (attributes and inline styles)."""
    for n in root.iter():
        for a in ("fill", "stroke", "stop-color", "flood-color"):
            v = n.get(a)
            if v and HEX.fullmatch(v.strip()):
                n.set(a, fn(v.strip().upper()))
        st = n.get("style")
        if st:
            n.set("style", HEX.sub(lambda m: fn(m.group(0).upper()), st))


def lum(h: str) -> float:
    h = h.lstrip("#")
    if len(h) == 3:
        h = "".join(c * 2 for c in h)
    r, g, b = (int(h[i:i + 2], 16) / 255 for i in (0, 2, 4))
    f = lambda c: c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)


def defs_of(root: ET.Element) -> ET.Element:
    d = root.find(Q("defs"))
    if d is None:
        d = ET.Element(Q("defs"))
        root.insert(0, d)
    return d


# ---------------------------------------------------------------- gold foil (from line-classic)
LINE_CLASSIC = {"ink": "#1D2D44", "spot": "#E4572E", "wash": "#F6D5C9", "paper": "#FFFFFF", "bg": "#FBF6EE"}


def gold(src: Path) -> str:
    root = ET.fromstring(src.read_text())
    g = ET.SubElement(defs_of(root), Q("linearGradient"), {"id": "gold", "gradientUnits": "userSpaceOnUse", "x1": "20", "y1": "20", "x2": "180", "y2": "180"})
    for off, col in [("0", "#8A6417"), (".28", "#E9C46A"), (".5", "#B8862B"), (".72", "#F7E2A0"), ("1", "#9C7424")]:
        ET.SubElement(g, Q("stop"), {"offset": off, "stop-color": col})
    m = {LINE_CLASSIC["ink"]: "url(#gold)", LINE_CLASSIC["spot"]: "url(#gold)", LINE_CLASSIC["wash"]: "#F3EAD6", LINE_CLASSIC["paper"]: "#FFFCF4", LINE_CLASSIC["bg"]: "#FBF6EE"}
    recolour(root, lambda c: m.get(c, c))
    return ET.tostring(root, encoding="unicode")


# ---------------------------------------------------------------- neon (from line-night)
LINE_NIGHT = {"ink": "#F3E9D2", "spot": "#F2C14E", "wash": "#2E3B5E", "paper": "#1F2A44"}
NEON_LINE, NEON_SPOT = "#62F3FF", "#FF5AD9"


def neon(src: Path) -> str:
    root = ET.fromstring(src.read_text())
    m = {LINE_NIGHT["ink"]: NEON_LINE, LINE_NIGHT["spot"]: NEON_SPOT, LINE_NIGHT["wash"]: "#151A35", LINE_NIGHT["paper"]: "#0E1226"}
    recolour(root, lambda c: m.get(c, c))
    # Glow: behind each bright line, the same line wider and fainter, twice.
    parents = {c: p for p in root.iter() for c in p}
    bright = {NEON_LINE, NEON_SPOT}
    targets = [n for n in root.iter() if n.get("stroke", "").upper() in bright or (n.get("fill", "").upper() in bright and n.tag != Q("g"))]
    for n in targets:
        col = (n.get("stroke") or n.get("fill")).upper()
        sw = float(n.get("stroke-width", "2.4")) if n.get("stroke", "").upper() in bright else 1.6
        parent = parents.get(n)
        if parent is None:
            continue
        idx = list(parent).index(n)
        for k, (mult, op) in enumerate([(3.6, ".16"), (2.1, ".32")]):
            c = copy.deepcopy(n)
            for x in c.iter():
                x.attrib.pop("id", None)
            c.set("fill", "none")
            c.set("stroke", col)
            c.set("stroke-width", f"{sw * mult:.2f}")
            c.set("stroke-linecap", "round")
            c.set("stroke-linejoin", "round")
            c.set("opacity", op)
            parent.insert(idx + k, c)
    return ET.tostring(root, encoding="unicode")


# ---------------------------------------------------------------- retro print (from papercut)
RETRO = ("#F4E9D4", "#E9B44C", "#E0704F", "#22385A")  # cream, mustard, coral, navy


def retro(src: Path) -> str:
    """Four print inks. The sticker's own colours are ranked light to dark and shared out evenly
    across the inks, so neighbouring shapes stay apart (a fixed threshold merged too many)."""
    root = ET.fromstring(src.read_text())
    used = set()
    recolour(root, lambda c: (used.add(c), c)[1])
    tones = sorted((c for c in used if c not in ("#FFF", "#FFFFFF")), key=lum, reverse=True)
    ink = {c: RETRO[min(len(RETRO) - 1, i * len(RETRO) // max(1, len(tones)))] for i, c in enumerate(tones)}
    recolour(root, lambda c: ink.get(c, c))
    return ET.tostring(root, encoding="unicode")


# ---------------------------------------------------------------- die-cut sticker (from papercut)
def diecut(src: Path) -> str:
    root = ET.fromstring(src.read_text())
    # A thick white cut edge, and a soft shadow ring under the whole sticker (flat shapes).
    for c in root.iter(Q("circle")):
        if c.get("r") == "92" and c.get("stroke", "").lower() in ("#fff", "#ffffff") and c.get("fill") == "none":
            c.set("r", "94")
            c.set("stroke-width", "9")
            c.set("opacity", "1")
    shadow = ET.Element(Q("g"), {"transform": "translate(0 2.4)"})
    for r, op in [(99, ".08"), (98, ".12")]:
        ET.SubElement(shadow, Q("circle"), {"cx": "100", "cy": "100", "r": str(r), "fill": "#2a1f14", "opacity": op})
    defs = root.find(Q("defs"))
    root.insert(1 if defs is not None else 0, shadow)
    return ET.tostring(root, encoding="unicode")


def papercut_base(d: Path) -> Path | None:
    for p in ("natural", "golden", "coastal", "meadow", "blush", "dusk"):
        f = d / f"papercut-{p}.svg"
        if f.exists():
            return f
    return None


if __name__ == "__main__":
    n = 0
    for root in sys.argv[1:]:
        for d in sorted(p for p in Path(root).iterdir() if p.is_dir()):
            lc, ln, pc = d / "line-classic.svg", d / "line-night.svg", papercut_base(d)
            if lc.exists():
                (d / "gold.svg").write_text(gold(lc))
            if ln.exists():
                (d / "neon.svg").write_text(neon(ln))
            if pc:
                (d / "retro.svg").write_text(retro(pc))
                (d / "diecut.svg").write_text(diecut(pc))
            n += 1
    print(f"styled {n} concepts")
