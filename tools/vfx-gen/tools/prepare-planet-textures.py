"""Prepare packaged sphere and ring inputs from the credited Solar System Scope downloads."""
import argparse
from math import exp
from pathlib import Path
from struct import pack
from zlib import compress, crc32

from PIL import Image, ImageFilter


PLANETS = ("mercury", "venus", "mars", "jupiter", "saturn", "uranus", "neptune")
# Faint stylized clouds let the low-contrast ice giant's axial motion read at game scale.
URANUS_CLOUDS = ((-12, 43, 23, 3.7, 28), (-17, 44, 6, 2.1, 9), (53, 20, 28, 4.2, 15),
                 (146, 30, 16, 3.6, 22), (-113, 52, 25, 4.1, 16),
                 (-51, -24, 18, 4.1, 21), (109, -37, 30, 5.5, 17))
SATURN_CLOUDS = ((-20, 31, 24, 3.2, 20), (-27, 32, 8, 2.0, 10), (66, 44, 20, 3.2, 14),
                 (144, 19, 30, 2.8, 13), (-116, 27, 18, 2.9, 16), (32, -22, 30, 3.0, 12))


def save_texture(image, path):
    """Write RGBA with filter 0, matching the formats the local renderer decodes."""
    w, h = image.size
    pixels = image.convert("RGBA").tobytes()
    rows = b"".join(b"\0" + pixels[y*4*w:(y+1)*4*w] for y in range(h))

    def chunk(kind, data):
        return pack(">I", len(data)) + kind + data + pack(">I", crc32(kind + data))

    path.write_bytes(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", pack(">IIBBBBB", w, h, 8, 6, 0, 0, 0))
                     + chunk(b"IDAT", compress(rows, 9)) + chunk(b"IEND", b""))


def clouds(lon, lat, marks):
    total = 0
    for cx, cy, spread_x, spread_y, strength in marks:
        dx = ((lon - cx + 180) % 360 - 180) / spread_x
        dy = (lat - cy) / spread_y
        total += strength * exp(-.5 * (dx*dx + dy*dy))
    return total


def adjust(color, planet, lon, lat):
    r, g, b = color
    if planet == "neptune":
        # Keep Neptune bluer than Uranus while softening the older Voyager-style color balance.
        rgb = (r*.88 + g*.26 + 9, g*.84 + b*.23 + 8, b*.79 + g*.12 + 15)
    elif planet == "venus":
        rgb = (r*.96 + 5, g*.98 + 4, b*.76 + g*.25 + 9)
    elif planet == "uranus":
        lift = clouds(lon, lat, URANUS_CLOUDS)
        rgb = (r + lift, g + lift*.61, b + lift*.45)
    elif planet == "saturn":
        lift = clouds(lon, lat, SATURN_CLOUDS)
        rgb = (r + lift*.7, g + lift*.9, b + lift)
    else:
        rgb = color
    return tuple(max(0, min(255, round(c))) for c in rgb)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    args = parser.parse_args()
    target = Path(__file__).resolve().parents[1] / "fx/earth/assets"
    for name in PLANETS:
        stem = "venus_atmosphere" if name == "venus" else name
        with Image.open(args.source / f"2k_{stem}.jpg") as original:
            # Wrap the neighboring longitude columns through the resize filter.
            w, h = original.size
            pad = 16
            joined = Image.new("RGB", (w + 2*pad, h))
            joined.paste(original, (pad, 0))
            joined.paste(original.crop((w-pad, 0, w, h)), (0, 0))
            joined.paste(original.crop((0, 0, pad, h)), (w+pad, 0))
            image = joined.resize((768, 384), Image.Resampling.LANCZOS, box=(pad, 0, w+pad, h))
        if name in {"neptune", "venus", "uranus", "saturn"}:
            w, h = image.size
            for y in range(h):
                lat = 90 - (y + .5) * 180 / h
                for x in range(w):
                    lon = (x + .5) * 360 / w - 180
                    image.putpixel((x, y), adjust(image.getpixel((x, y)), name, lon, lat))
        if name == "mercury":
            image = image.filter(ImageFilter.UnsharpMask(radius=1.1, percent=38, threshold=3))
        save_texture(image, target / f"ssscope-{name}-view.png")
    with Image.open(args.source / "2k_saturn_ring_alpha.png") as rings:
        save_texture(rings.resize((512, 1), Image.Resampling.LANCZOS), target / "saturn-ring-profile.png")


if __name__ == "__main__":
    main()
