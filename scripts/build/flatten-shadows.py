#!/usr/bin/env python3
"""
Replace the papercut stickers' soft drop-shadow filters with flat, offset shadow shapes.

Why: iPhones (Safari, and Chrome, which uses the same engine) draw an SVG <img> that contains
filters at low resolution and then stretch it, so papercut stickers looked blurry on phones
(especially when zoomed). Plain shapes are drawn sharp at any size, on screen and in print.

Each element with filter="url(#ps)" / "url(#psl)" gets two copies of itself just behind it, in the
shadow colour, nudged down (a stepped "paper layer" shadow); the filter and its definition go.

    python3 scripts/build/flatten-shadows.py public/stickers/originals design/activity-art/out
Idempotent: files without those filters are left alone.
"""
import copy
import re
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

SVG = "http://www.w3.org/2000/svg"
ET.register_namespace("", SVG)
Q = lambda t: f"{{{SVG}}}{t}"

# (offset down, opacity) for the stacked shadow: close and darker, then further and fainter.
STEPS = [(1.1, 0.16), (2.4, 0.12)]


def shadow_copy(el: ET.Element, colour: str) -> ET.Element:
    c = copy.deepcopy(el)
    for n in c.iter():
        n.attrib.pop("filter", None)
        n.attrib.pop("id", None)
        if n.get("fill") not in (None, "none"):
            n.set("fill", colour)
        if n.get("stroke") not in (None, "none"):
            n.set("stroke", colour)
        # inline styles with colours (rare in these files)
        st = n.get("style")
        if st:
            st = re.sub(r"fill:\s*(?!none)[^;]+", f"fill:{colour}", st)
            st = re.sub(r"stroke:\s*(?!none)[^;]+", f"stroke:{colour}", st)
            n.set("style", st)
    # A shape with no fill of its own inherits it: give the copy the shadow colour.
    if c.get("fill") is None and c.tag != Q("g"):
        c.set("fill", colour)
    if c.tag == Q("g") and c.get("fill") is None:
        c.set("fill", colour)
    return c


def flatten(path: Path) -> bool:
    text = path.read_text()
    if "feDropShadow" not in text:
        return False
    root = ET.fromstring(text)
    # Shadow settings from the filter definitions (fall back to the generator's defaults).
    shadows = {}
    for f in root.iter(Q("filter")):
        ds = f.find(Q("feDropShadow"))
        if ds is None:
            continue
        shadows[f.get("id")] = ds.get("flood-color", "#2a1f14")
    if not shadows:
        return False
    parents = {c: p for p in root.iter() for c in p}
    targets = [el for el in root.iter() if (m := re.fullmatch(r"url\(#([^)]+)\)", el.get("filter", ""))) and m.group(1) in shadows]
    for el in targets:
        colour = shadows[re.fullmatch(r"url\(#([^)]+)\)", el.get("filter")).group(1)]
        parent = parents[el]
        idx = list(parent).index(el)
        for k, (dy, op) in enumerate(STEPS):
            g = ET.Element(Q("g"), {"transform": f"translate(0 {dy})", "opacity": str(op)})
            g.append(shadow_copy(el, colour))
            parent.insert(idx + k, g)
        del el.attrib["filter"]
    # Drop the now-unused filter definitions.
    for defs in root.iter(Q("defs")):
        for f in list(defs):
            if f.tag == Q("filter") and f.get("id") in shadows:
                defs.remove(f)
    path.write_text(ET.tostring(root, encoding="unicode"))
    return True


if __name__ == "__main__":
    n = 0
    for d in sys.argv[1:]:
        for p in Path(d).rglob("papercut-*.svg"):
            n += flatten(p)
    print(f"flattened {n} files")
