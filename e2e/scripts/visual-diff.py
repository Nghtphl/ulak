#!/usr/bin/env python3
"""Pixel comparison of scan-out screenshots against e2e/baseline (son_rotus gate 3).
usage: visual-diff.py <scan dir> ; prints one line per image: name, size change, % pixels that differ."""
import sys, os
from PIL import Image, ImageChops
here = os.path.dirname(os.path.abspath(__file__))
base = os.path.join(here, "..", "baseline")
scan = sys.argv[1]
for f in sorted(os.listdir(base)):
    if not f.endswith(".png"): continue
    a = Image.open(os.path.join(base, f)).convert("RGB")
    p = os.path.join(scan, f)
    if not os.path.exists(p):
        print(f"{f}: MISSING"); continue
    b = Image.open(p).convert("RGB")
    if a.size != b.size:
        h = min(a.size[1], b.size[1]); w = min(a.size[0], b.size[0])
        a2, b2 = a.crop((0, 0, w, h)), b.crop((0, 0, w, h)); note = f"size {a.size} -> {b.size}, compared top {w}x{h}"
    else:
        a2, b2, note = a, b, "same size"
    d = ImageChops.difference(a2, b2).convert("L").point(lambda v: 255 if v > 16 else 0)
    n = sum(1 for v in d.getdata() if v)
    print(f"{f}: {100.0 * n / (a2.size[0] * a2.size[1]):.2f}% differ ({note})")
