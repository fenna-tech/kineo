#!/usr/bin/env python3
"""Deterministic sRGB <-> OKLCH conversion and WCAG 2.2 / APCA contrast checker.

Zero external dependencies (Python 3.8+ stdlib only).

Usage:
  python3 contrast_check.py "#111827" "#FAFAF9"
  python3 contrast_check.py --convert "#2A63D4"
  python3 contrast_check.py --pairs "body:#1C1917/#FAFAF9" "muted:#57534E/#FAFAF9" "cta:#FFFFFF/#0F766E"
  python3 contrast_check.py --pairs ... --json
"""

from __future__ import annotations

import argparse
import json
import math
import re
import sys
from typing import Tuple


def clamp01(x: float) -> float:
    return max(0.0, min(1.0, x))


def srgb_to_linear(c: float) -> float:
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def linear_to_srgb(c: float) -> float:
    c = clamp01(c)
    return 12.92 * c if c <= 0.0031308 else 1.055 * (c ** (1.0 / 2.4)) - 0.055


def rgb_to_oklab(r: float, g: float, b: float) -> Tuple[float, float, float]:
    """Convert normalized sRGB [0..1] to OKLab (L, a, b)."""
    lr = srgb_to_linear(r)
    lg = srgb_to_linear(g)
    lb = srgb_to_linear(b)

    l = 0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb
    m = 0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb
    s = 0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb

    l_ = math.copysign(abs(l) ** (1.0 / 3.0), l)
    m_ = math.copysign(abs(m) ** (1.0 / 3.0), m)
    s_ = math.copysign(abs(s) ** (1.0 / 3.0), s)

    L = 0.2104542553 * l_ + 0.7936177850 * m_ - 0.0040720468 * s_
    a = 1.9779984951 * l_ - 2.4285922050 * m_ + 0.4505937099 * s_
    b_val = 0.0259040371 * l_ + 0.7827717662 * m_ - 0.8086757660 * s_
    return (L, a, b_val)


def oklab_to_rgb(L: float, a: float, b_val: float) -> Tuple[float, float, float, bool]:
    """Convert OKLab to normalized sRGB [0..1], returning (r, g, b, in_gamut)."""
    l_ = L + 0.3963377774 * a + 0.2158037573 * b_val
    m_ = L - 0.1055613458 * a - 0.0638541728 * b_val
    s_ = L - 0.0894841775 * a - 1.2914855480 * b_val

    l = l_ ** 3
    m = m_ ** 3
    s = s_ ** 3

    lr = +4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s
    lg = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s
    lb = -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s

    in_gamut = (-0.0005 <= lr <= 1.0005) and (-0.0005 <= lg <= 1.0005) and (-0.0005 <= lb <= 1.0005)
    return (linear_to_srgb(lr), linear_to_srgb(lg), linear_to_srgb(lb), in_gamut)


def rgb_to_oklch(r: float, g: float, b: float) -> Tuple[float, float, float]:
    L, a, b_val = rgb_to_oklab(r, g, b)
    C = math.sqrt(a * a + b_val * b_val)
    H = (math.degrees(math.atan2(b_val, a)) + 360.0) % 360.0 if C > 1e-6 else 0.0
    return (L, C, H)


def oklch_to_rgb(L: float, C: float, H: float) -> Tuple[float, float, float, bool]:
    rad = math.radians(H)
    return oklab_to_rgb(L, C * math.cos(rad), C * math.sin(rad))


def parse_color(spec: str) -> Tuple[int, int, int, bool]:
    """Parse #RGB, #RRGGBB, rgb(r,g,b), or oklch(L C H) -> (R, G, B, in_gamut)."""
    s = spec.strip().lower()
    if s.startswith("#"):
        h = s[1:]
        if len(h) == 3:
            h = "".join(ch * 2 for ch in h)
        if len(h) == 6:
            return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16), True)
        raise ValueError(f"Invalid hex color: {spec}")

    m_rgb = re.match(r"rgb\(\s*(\d+)\s*[,\s]\s*(\d+)\s*[,\s]\s*(\d+)\s*\)", s)
    if m_rgb:
        return (int(m_rgb.group(1)), int(m_rgb.group(2)), int(m_rgb.group(3)), True)

    m_ok = re.match(r"oklch\(\s*([\d.]+%?)\s+([\d.]+)\s+([\d.]+)(?:deg)?\s*\)", s)
    if m_ok:
        raw_l = m_ok.group(1)
        L = float(raw_l[:-1]) / 100.0 if raw_l.endswith("%") else float(raw_l)
        C = float(m_ok.group(2))
        H = float(m_ok.group(3))
        r, g, b, in_gamut = oklch_to_rgb(L, C, H)
        return (round(r * 255), round(g * 255), round(b * 255), in_gamut)

    raise ValueError(f"Unsupported color format: {spec}")


def rgb_to_hex(rgb: Tuple[int, int, int]) -> str:
    return f"#{rgb[0]:02X}{rgb[1]:02X}{rgb[2]:02X}"


def wcag_relative_luminance(rgb: Tuple[int, int, int]) -> float:
    r, g, b = (srgb_to_linear(c / 255.0) for c in rgb)
    return 0.2126 * r + 0.7152 * g + 0.0722 * b


def wcag_contrast_ratio(fg: Tuple[int, int, int], bg: Tuple[int, int, int]) -> float:
    l1 = wcag_relative_luminance(fg)
    l2 = wcag_relative_luminance(bg)
    lighter, darker = (l1, l2) if l1 >= l2 else (l2, l1)
    return (lighter + 0.05) / (darker + 0.05)


def apca_lc(fg: Tuple[int, int, int], bg: Tuple[int, int, int]) -> float:
    """Compute APCA-W3 0.0.98G-4g Lc perceptual lightness contrast."""
    def y_apca(rgb: Tuple[int, int, int]) -> float:
        r, g, b = rgb[0] / 255.0, rgb[1] / 255.0, rgb[2] / 255.0
        y = 0.2126729 * (r ** 2.4) + 0.7151522 * (g ** 2.4) + 0.0721750 * (b ** 2.4)
        return y + ((0.022 - y) ** 1.414) if y < 0.022 else y

    yt = y_apca(fg)
    yb = y_apca(bg)
    if abs(yb - yt) < 0.0005:
        return 0.0

    if yb > yt:  # Dark text on light background (BoW)
        sapc = ((yb ** 0.56) - (yt ** 0.57)) * 1.14
        out = 0.0 if sapc < 0.1 else sapc - 0.027
    else:  # Light text on dark background (WoB)
        sapc = ((yb ** 0.65) - (yt ** 0.62)) * 1.14
        out = 0.0 if sapc > -0.1 else sapc + 0.027
    return round(out * 100.0, 1)


def describe_color(spec: str) -> dict:
    r, g, b, in_gamut = parse_color(spec)
    L, C, H = rgb_to_oklch(r / 255.0, g / 255.0, b / 255.0)
    return {
        "input": spec,
        "hex": rgb_to_hex((r, g, b)),
        "rgb": f"rgb({r}, {g}, {b})",
        "oklch": f"oklch({L:.4f} {C:.4f} {H:.1f})",
        "oklch_components": {"L": round(L, 4), "C": round(C, 4), "H": round(H, 1)},
        "in_srgb_gamut": in_gamut,
    }


def evaluate_pair(fg_spec: str, bg_spec: str, label: str = "pair") -> dict:
    fg_r, fg_g, fg_b, fg_gamut = parse_color(fg_spec)
    bg_r, bg_g, bg_b, bg_gamut = parse_color(bg_spec)
    fg_rgb = (fg_r, fg_g, fg_b)
    bg_rgb = (bg_r, bg_g, bg_b)

    ratio = round(wcag_contrast_ratio(fg_rgb, bg_rgb), 2)
    lc = apca_lc(fg_rgb, bg_rgb)
    abs_lc = abs(lc)

    return {
        "label": label,
        "fg": describe_color(fg_spec),
        "bg": describe_color(bg_spec),
        "wcag_ratio": ratio,
        "wcag_aa_normal": ratio >= 4.5,
        "wcag_aa_large_or_ui": ratio >= 3.0,
        "wcag_aaa_normal": ratio >= 7.0,
        "apca_lc": lc,
        "apca_body_75": abs_lc >= 75.0,
        "apca_content_60": abs_lc >= 60.0,
        "apca_large_ui_45": abs_lc >= 45.0,
        "both_in_srgb_gamut": fg_gamut and bg_gamut,
    }


def format_pair_row(res: dict) -> str:
    aa = "PASS" if res["wcag_aa_normal"] else ("LARGE/UI" if res["wcag_aa_large_or_ui"] else "FAIL")
    aaa = "AAA" if res["wcag_aaa_normal"] else "-"
    gamut = "" if res["both_in_srgb_gamut"] else " [OUT-OF-GAMUT]"
    return (
        f"{res['label']:<18} {res['fg']['hex']} on {res['bg']['hex']} | "
        f"WCAG {res['wcag_ratio']:>5.2f}:1 ({aa:<8} {aaa:<3}) | "
        f"APCA Lc {res['apca_lc']:>+6.1f}{gamut}"
    )


def main() -> int:
    parser = argparse.ArgumentParser(description="Exact OKLCH conversion and WCAG 2.2 / APCA contrast checker.")
    parser.add_argument("colors", nargs="*", help="Two colors: <foreground> <background>")
    parser.add_argument("--convert", nargs="+", help="Convert one or more colors between HEX, RGB, and OKLCH")
    parser.add_argument("--pairs", nargs="+", help="Batch pairs formatted as label:fg/bg (or fg/bg)")
    parser.add_argument("--json", action="store_true", help="Output JSON")
    args = parser.parse_args()

    if args.convert:
        results = [describe_color(c) for c in args.convert]
        if args.json:
            print(json.dumps(results, indent=2))
        else:
            for item in results:
                g = "" if item["in_srgb_gamut"] else " [OUT-OF-GAMUT]"
                print(f"{item['input']:<24} -> {item['hex']} | {item['rgb']:<18} | {item['oklch']}{g}")
        return 0

    pairs_to_eval = []
    if args.pairs:
        for idx, spec in enumerate(args.pairs, start=1):
            if ":" in spec and "/" in spec.split(":", 1)[1]:
                label, pair_part = spec.split(":", 1)
            else:
                label, pair_part = f"pair-{idx}", spec
            fg_s, bg_s = pair_part.split("/", 1)
            pairs_to_eval.append((label.strip(), fg_s.strip(), bg_s.strip()))
    elif len(args.colors) == 2:
        pairs_to_eval.append(("pair", args.colors[0], args.colors[1]))
    else:
        parser.print_help()
        return 2

    results = [evaluate_pair(fg, bg, label) for label, fg, bg in pairs_to_eval]
    if args.json:
        print(json.dumps(results, indent=2))
    else:
        for res in results:
            print(format_pair_row(res))

    any_fail = any(not r["wcag_aa_large_or_ui"] for r in results)
    return 1 if any_fail else 0


if __name__ == "__main__":
    sys.exit(main())
