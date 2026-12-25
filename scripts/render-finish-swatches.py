#!/usr/bin/env python3
"""Redraw Fortune finish swatches from the Cupforged coupons.

The redraw keeps each coupon's color, sheen, and grain. It removes the photo
ground, cleans the circular edge, and frames the disc for the dark picker.
"""

from __future__ import annotations

import argparse
import json
from collections import deque
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parents[1]
CATALOG = ROOT / "theme" / "assets" / "ff-finish-catalog.json"
OUT_DIR = ROOT / "theme" / "assets"
DEFAULT_REFS = Path("/tmp/cf-hires")
SIZE = 768
OUT_SIZE = 512
DISC = 0.972
GROUND = np.array([11, 11, 12], dtype=np.float32)

REF_ALIAS = {
    "polished-black": "polished",
    "triple-chrome": "chrome",
    "24k-gold-chrome": "chrome-gold",
}


def smoothstep(edge0: float, edge1: float, x: np.ndarray) -> np.ndarray:
    t = np.clip((x - edge0) / (edge1 - edge0), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def luminance(rgb: np.ndarray) -> np.ndarray:
    return rgb[..., 0] * 0.2126 + rgb[..., 1] * 0.7152 + rgb[..., 2] * 0.0722


def flood_background(rgb: np.ndarray) -> np.ndarray:
    h, w = rgb.shape[:2]
    # Coupon faces can be light, but the photo ground is a flat white.
    candidate = (rgb.min(axis=2) >= 250) & ((rgb.max(axis=2) - rgb.min(axis=2)) <= 6)
    background = np.zeros((h, w), dtype=bool)
    queue: deque[tuple[int, int]] = deque()

    def push(y: int, x: int) -> None:
        if candidate[y, x] and not background[y, x]:
            background[y, x] = True
            queue.append((y, x))

    for x in range(w):
        push(0, x)
        push(h - 1, x)
    for y in range(h):
        push(y, 0)
        push(y, w - 1)
    while queue:
        y, x = queue.popleft()
        if y > 0:
            push(y - 1, x)
        if y + 1 < h:
            push(y + 1, x)
        if x > 0:
            push(y, x - 1)
        if x + 1 < w:
            push(y, x + 1)
    return background


def disc_geometry(rgb: np.ndarray, circular: bool) -> tuple[float, float, float]:
    h, w = rgb.shape[:2]
    if not circular:
        return (h - 1) / 2.0, (w - 1) / 2.0, min(h, w) * 0.5 - 1.5

    background = flood_background(rgb)
    mask = ~background
    if not mask.any():
        raise RuntimeError("coupon disc was not found")
    ys, xs = np.where(mask)
    cy = float(ys.mean())
    cx = float(xs.mean())

    neighbor_bg = np.zeros_like(mask)
    neighbor_bg[1:] |= background[:-1]
    neighbor_bg[:-1] |= background[1:]
    neighbor_bg[:, 1:] |= background[:, :-1]
    neighbor_bg[:, :-1] |= background[:, 1:]
    edge = mask & neighbor_bg
    ey, ex = np.where(edge)
    if ey.size < 24:
        radius = min(h, w) * 0.5 - 1.0
    else:
        radius = float(np.median(np.sqrt((ey - cy) ** 2 + (ex - cx) ** 2)))
    # Keep the coupon rim. Stay inside the photo-ground fringe and the square crop.
    return cy, cx, max(8.0, radius - max(3.2, radius * 0.012))


def resample_disc(image: Image.Image, cy: float, cx: float, radius: float) -> np.ndarray:
    out_radius = (SIZE - 1) * 0.5 * DISC
    scale = radius / out_radius
    origin = (SIZE - 1) * 0.5
    # One high-quality resample from the native coupon. A second upscale softens grain.
    matrix = (scale, 0.0, cx - origin * scale, 0.0, scale, cy - origin * scale)
    warped = image.transform(
        (SIZE, SIZE),
        Image.Transform.AFFINE,
        matrix,
        resample=Image.Resampling.BICUBIC,
        fillcolor=(255, 255, 255),
    )
    return np.asarray(warped).astype(np.float32)


def clean_fringe(body: np.ndarray, rr: np.ndarray) -> np.ndarray:
    """Replace photo-ground bleed with the coupon color just inside the rim."""
    yy, xx = np.indices(rr.shape)
    # Stay on the same rim. A deeper sample would erase the coupon's own edge light.
    scale = np.clip((rr - 0.012) / np.maximum(rr, 1e-4), 0.0, 1.0)
    src_y = np.clip(np.rint((yy - (SIZE - 1) * 0.5) * scale + (SIZE - 1) * 0.5), 0, SIZE - 1).astype(np.int32)
    src_x = np.clip(np.rint((xx - (SIZE - 1) * 0.5) * scale + (SIZE - 1) * 0.5), 0, SIZE - 1).astype(np.int32)
    inward = body[src_y, src_x]
    white = np.array([255.0, 255.0, 255.0], dtype=np.float32)
    dist = np.linalg.norm(body - white, axis=2)
    inward_dist = np.linalg.norm(inward - white, axis=2)
    ring = (rr > DISC - 0.034) & (rr < DISC + 0.016)
    lighter = luminance(body) > luminance(inward) + 3.0
    toward_white = dist + 14.0 < inward_dist
    min_rise = body.min(axis=2) > inward.min(axis=2) + 8.0
    fringe = ring & lighter & (toward_white | min_rise)
    cleaned = body.copy()
    cleaned[fringe] = inward[fringe]
    return cleaned


def clarify(body: np.ndarray, cover: np.ndarray) -> np.ndarray:
    face = cover > 0.94
    if not face.any():
        return body
    grain = float(np.std(luminance(body)[face]))
    # Native coupons already carry the grain. Lift only enough to survive the thumbnail.
    amount = 0.10 if grain >= 6.0 else 0.06
    image = Image.fromarray(np.clip(body, 0, 255).astype(np.uint8), mode="RGB")
    soft = np.asarray(image.filter(ImageFilter.GaussianBlur(radius=0.8))).astype(np.float32)
    return np.clip(body + (body - soft) * amount, 0, 255)


def separate_dark_edge(body: np.ndarray, cover: np.ndarray, rr: np.ndarray) -> np.ndarray:
    """Keep a dark disc readable when its own rim sits on the picker ground."""
    face = cover > 0.92
    if not face.any():
        return body
    rim_band = (rr > DISC - 0.03) & (rr < DISC - 0.006) & face
    if not rim_band.any():
        return body
    rim_lum = float(np.median(luminance(body)[rim_band]))
    face_lum = float(np.median(luminance(body)[face]))
    if face_lum > 42 or rim_lum > 38:
        return body
    edge = smoothstep(DISC - 0.028, DISC - 0.008, rr) * (1.0 - smoothstep(DISC - 0.002, DISC + 0.01, rr))
    strength = 0.34 if rim_lum < 22 else 0.18
    rim_color = np.array([92, 94, 100], dtype=np.float32)
    amount = (edge * strength)[..., None]
    return body * (1.0 - amount) + rim_color * amount


def polished_black(body: np.ndarray) -> np.ndarray:
    lum = luminance(body)
    lo, hi = np.percentile(lum, [4, 99])
    tone = np.clip((lum - lo) / max(float(hi - lo), 1.0), 0.0, 1.0)
    dark = np.array([8, 9, 11], dtype=np.float32)
    mid = np.array([28, 31, 36], dtype=np.float32)
    bright = np.array([214, 220, 228], dtype=np.float32)
    out = dark + (mid - dark) * smoothstep(0.02, 0.48, tone)[..., None]
    return out + (bright - out) * smoothstep(0.62, 0.98, tone)[..., None]


def richer_gold(body: np.ndarray) -> np.ndarray:
    out = body.copy()
    out[..., 0] = np.clip(body[..., 0] * 1.02 + 2, 0, 255)
    out[..., 1] = np.clip(body[..., 1] * 0.98 + 1, 0, 255)
    out[..., 2] = np.clip(body[..., 2] * 0.78, 0, 255)
    return out


def harder_chrome(body: np.ndarray) -> np.ndarray:
    return np.clip((body - 128.0) * 1.06 + 130.0, 0, 255)


def render_finish(slug: str, refs: Path) -> Image.Image:
    ref = REF_ALIAS.get(slug, slug)
    path = refs / f"{ref}.jpg"
    if not path.exists():
        raise FileNotFoundError(path)
    image = Image.open(path).convert("RGB")
    src = np.asarray(image)
    corners = np.stack([src[2, 2], src[2, -3], src[-3, 2], src[-3, -3]])
    circular = bool(np.all(corners.min(axis=1) > 240))
    cy, cx, radius = disc_geometry(src, circular)
    body = resample_disc(image, cy, cx, radius)

    coords = np.linspace(-1.0, 1.0, SIZE, dtype=np.float32)
    xx, yy = np.meshgrid(coords, coords)
    rr = np.sqrt(xx * xx + yy * yy)
    body = clean_fringe(body, rr)
    cover = 1.0 - smoothstep(DISC - 0.006, DISC + 0.005, rr)

    body = clarify(body, cover)
    if slug == "polished-black":
        body = polished_black(body)
    elif slug == "24k-gold-chrome":
        body = richer_gold(body)
    elif slug == "triple-chrome":
        body = harder_chrome(body)
    body = separate_dark_edge(body, cover, rr)

    canvas = GROUND[None, None, :] * (1.0 - cover[..., None]) + body * cover[..., None]
    rendered = Image.fromarray(np.clip(canvas, 0, 255).astype(np.uint8), mode="RGB")
    rendered = rendered.resize((OUT_SIZE, OUT_SIZE), Image.Resampling.LANCZOS)
    return rendered.filter(ImageFilter.UnsharpMask(radius=0.55, percent=28, threshold=3))


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--only", default="", help="Comma-separated slugs to render")
    parser.add_argument("--out", default="", help="Optional output directory")
    parser.add_argument("--refs", default=str(DEFAULT_REFS), help="Cupforged coupon directory")
    args = parser.parse_args()
    catalog = json.loads(CATALOG.read_text())
    wanted = {slug.strip() for slug in args.only.split(",") if slug.strip()}
    out_dir = Path(args.out) if args.out else OUT_DIR
    refs = Path(args.refs)
    out_dir.mkdir(parents=True, exist_ok=True)
    count = 0
    for item in catalog["finishes"]:
        if wanted and item["slug"] not in wanted:
            continue
        render_finish(item["slug"], refs).save(
            out_dir / item["file"],
            quality=94,
            optimize=True,
            subsampling=0,
        )
        count += 1
        print(item["slug"], flush=True)
    print(f"rendered {count} swatches")


if __name__ == "__main__":
    main()
