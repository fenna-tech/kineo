#!/usr/bin/env python3
"""Deterministic image color extractor -> HEX, RGB, OKLCH & suggested semantic roles.

Works with zero external Python packages on macOS (uses built-in `sips` + stdlib BMP reader),
and automatically uses Pillow (PIL) if available on any OS.

Usage:
  python3 color_extract.py /path/to/screenshot-or-logo.png
  python3 color_extract.py /path/to/image.jpg --clusters 8 --json
"""

from __future__ import annotations

import argparse
import json
import math
import os
import random
import struct
import subprocess
import sys
import tempfile
from typing import List, Tuple

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

from contrast_check import (  # noqa: E402
    apca_lc,
    oklab_to_rgb,
    rgb_to_hex,
    rgb_to_oklab,
    rgb_to_oklch,
    wcag_contrast_ratio,
)


def load_pixels_with_pil(image_path: str, max_dim: int = 160) -> List[Tuple[int, int, int]]:
    from PIL import Image  # type: ignore

    img = Image.open(image_path).convert("RGBA")
    img.thumbnail((max_dim, max_dim))
    pixels = []
    for r, g, b, a in img.getdata():
        if a >= 128:
            pixels.append((r, g, b))
    return pixels


def load_pixels_with_sips_bmp(image_path: str, max_dim: int = 160) -> List[Tuple[int, int, int]]:
    """Convert any macOS-supported image to an uncompressed BMP via `sips` and read RGB bytes."""
    with tempfile.NamedTemporaryFile(suffix=".bmp", delete=False) as tmp:
        bmp_path = tmp.name
    try:
        # Query dimensions first so `sips` never upscales (which blurs flat brand colors)
        dim_proc = subprocess.run(
            ["sips", "-g", "pixelWidth", "-g", "pixelHeight", image_path],
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            check=False,
        )
        needs_resize = False
        for line in dim_proc.stdout.splitlines():
            if "pixelWidth:" in line or "pixelHeight:" in line:
                try:
                    if int(line.split(":", 1)[1].strip()) > max_dim:
                        needs_resize = True
                except ValueError:
                    pass

        cmd = ["sips", "-s", "format", "bmp"]
        if needs_resize:
            cmd.extend(["-Z", str(max_dim)])
        cmd.extend([image_path, "--out", bmp_path])

        proc = subprocess.run(
            cmd,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            check=False,
        )
        if proc.returncode != 0:
            raise RuntimeError(f"sips failed: {proc.stderr.decode('utf-8', errors='replace').strip()}")

        with open(bmp_path, "rb") as f:
            data = f.read()
    finally:
        if os.path.exists(bmp_path):
            os.remove(bmp_path)

    if data[:2] != b"BM":
        raise RuntimeError("Unexpected BMP output from sips")

    pixel_offset = struct.unpack_from("<I", data, 10)[0]
    width = struct.unpack_from("<i", data, 18)[0]
    height_raw = struct.unpack_from("<i", data, 22)[0]
    bpp = struct.unpack_from("<H", data, 28)[0]
    compression = struct.unpack_from("<I", data, 30)[0]

    if bpp not in (24, 32) or compression not in (0, 3):
        raise RuntimeError(f"Unsupported BMP format: bpp={bpp}, compression={compression}")

    height = abs(height_raw)
    bytes_per_px = bpp // 8
    row_stride = ((width * bytes_per_px + 3) // 4) * 4

    pixels: List[Tuple[int, int, int]] = []
    for y in range(height):
        row_start = pixel_offset + y * row_stride
        for x in range(width):
            idx = row_start + x * bytes_per_px
            if idx + bytes_per_px > len(data):
                continue
            b = data[idx]
            g = data[idx + 1]
            r = data[idx + 2]
            if bytes_per_px == 4:
                a = data[idx + 3]
                # Some BMP writers set alpha=0 for opaque 32-bit images; keep all unless mixed transparency exists
                pixels.append((r, g, b))
            else:
                pixels.append((r, g, b))
    return pixels


def load_pixels(image_path: str, max_dim: int = 160) -> List[Tuple[int, int, int]]:
    try:
        return load_pixels_with_pil(image_path, max_dim=max_dim)
    except ImportError:
        return load_pixels_with_sips_bmp(image_path, max_dim=max_dim)


def kmeans_oklab(
    pixels: List[Tuple[int, int, int]], k: int = 8, max_iters: int = 20
) -> List[dict]:
    """Deterministic seeded k-means++ clustering in perceptual OKLab space."""
    if not pixels:
        return []

    rng = random.Random(42)
    sample = pixels if len(pixels) <= 8000 else rng.sample(pixels, 8000)
    lab_points = [rgb_to_oklab(r / 255.0, g / 255.0, b / 255.0) for r, g, b in sample]

    # Deduplicate initial candidate centers using k-means++ seeding
    k = min(k, max(1, len(set(sample))))
    centers: List[Tuple[float, float, float]] = [lab_points[0]]
    while len(centers) < k:
        dists = []
        for p in lab_points:
            d = min((p[0] - c[0]) ** 2 + (p[1] - c[1]) ** 2 + (p[2] - c[2]) ** 2 for c in centers)
            dists.append(d)
        total = sum(dists)
        if total <= 1e-12:
            break
        r_val = rng.random() * total
        acc = 0.0
        chosen = lab_points[-1]
        for p, d in zip(lab_points, dists):
            acc += d
            if acc >= r_val:
                chosen = p
                break
        centers.append(chosen)

    assignments = [0] * len(lab_points)
    for _ in range(max_iters):
        changed = False
        sums = [[0.0, 0.0, 0.0, 0] for _ in range(len(centers))]
        for idx, p in enumerate(lab_points):
            best_c = 0
            best_d = float("inf")
            for ci, c in enumerate(centers):
                d = (p[0] - c[0]) ** 2 + (p[1] - c[1]) ** 2 + (p[2] - c[2]) ** 2
                if d < best_d:
                    best_d = d
                    best_c = ci
            if assignments[idx] != best_c:
                assignments[idx] = best_c
                changed = True
            sums[best_c][0] += p[0]
            sums[best_c][1] += p[1]
            sums[best_c][2] += p[2]
            sums[best_c][3] += 1

        for ci, s in enumerate(sums):
            if s[3] > 0:
                centers[ci] = (s[0] / s[3], s[1] / s[3], s[2] / s[3])
        if not changed:
            break

    total_pts = len(lab_points)
    counts = [0] * len(centers)
    for a in assignments:
        counts[a] += 1

    clusters = []
    for ci, c in enumerate(centers):
        if counts[ci] == 0:
            continue
        r_f, g_f, b_f, _ = oklab_to_rgb(c[0], c[1], c[2])
        rgb = (round(r_f * 255), round(g_f * 255), round(b_f * 255))
        L, C, H = rgb_to_oklch(rgb[0] / 255.0, rgb[1] / 255.0, rgb[2] / 255.0)
        clusters.append(
            {
                "hex": rgb_to_hex(rgb),
                "rgb": list(rgb),
                "oklch": f"oklch({L:.4f} {C:.4f} {H:.1f})",
                "L": round(L, 4),
                "C": round(C, 4),
                "H": round(H, 1),
                "coverage_pct": round((counts[ci] / total_pts) * 100.0, 2),
                "category": "neutral" if C < 0.035 else "chromatic",
            }
        )

    clusters.sort(key=lambda x: x["coverage_pct"], reverse=True)
    return clusters


def suggest_roles(clusters: List[dict]) -> dict:
    if not clusters:
        return {}
    bg = clusters[0]
    bg_rgb = tuple(bg["rgb"])

    # Pick highest-contrast neutral or dark/light cluster as primary text
    best_text = max(clusters, key=lambda c: wcag_contrast_ratio(tuple(c["rgb"]), bg_rgb))
    chromatics = [c for c in clusters if c["category"] == "chromatic"]
    primary_accent = max(chromatics, key=lambda c: c["C"] * math.sqrt(max(c["coverage_pct"], 0.2))) if chromatics else None

    roles = {
        "dominant_background": bg["hex"],
        "highest_contrast_text": {
            "hex": best_text["hex"],
            "wcag_on_bg": round(wcag_contrast_ratio(tuple(best_text["rgb"]), bg_rgb), 2),
            "apca_lc_on_bg": apca_lc(tuple(best_text["rgb"]), bg_rgb),
        },
    }
    if primary_accent:
        acc_rgb = tuple(primary_accent["rgb"])
        roles["primary_accent_candidate"] = {
            "hex": primary_accent["hex"],
            "oklch": primary_accent["oklch"],
            "wcag_on_bg": round(wcag_contrast_ratio(acc_rgb, bg_rgb), 2),
            "wcag_white_on_accent": round(wcag_contrast_ratio((255, 255, 255), acc_rgb), 2),
            "wcag_black_on_accent": round(wcag_contrast_ratio((17, 17, 17), acc_rgb), 2),
        }
    return roles


def main() -> int:
    parser = argparse.ArgumentParser(description="Deterministic image color palette extractor (HEX + OKLCH).")
    parser.add_argument("image", help="Path to PNG, JPG, WebP, HEIC, or BMP image")
    parser.add_argument("--clusters", type=int, default=8, help="Number of OKLab clusters (default: 8)")
    parser.add_argument("--json", action="store_true", help="Output JSON")
    args = parser.parse_args()

    if not os.path.isfile(args.image):
        print(f"Error: file not found: {args.image}", file=sys.stderr)
        return 2

    pixels = load_pixels(args.image)
    clusters = kmeans_oklab(pixels, k=args.clusters)
    roles = suggest_roles(clusters)

    payload = {
        "source": os.path.abspath(args.image),
        "sampled_pixels": len(pixels),
        "palette": clusters,
        "suggested_roles": roles,
    }

    if args.json:
        print(json.dumps(payload, indent=2))
        return 0

    print(f"Source: {payload['source']} ({payload['sampled_pixels']} px sampled)")
    print("-" * 82)
    print(f"{'HEX':<9} {'Coverage':>8}  {'Type':<10} {'OKLCH':<28} {'RGB'}")
    print("-" * 82)
    for c in clusters:
        rgb_str = f"rgb({c['rgb'][0]}, {c['rgb'][1]}, {c['rgb'][2]})"
        print(f"{c['hex']:<9} {c['coverage_pct']:>7.2f}%  {c['category']:<10} {c['oklch']:<28} {rgb_str}")

    print("\nSuggested Role Anchors (verify & refine with better-colors):")
    print(json.dumps(roles, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
