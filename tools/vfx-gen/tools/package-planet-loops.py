"""Validate a batch of rendered planet loops and package only 168px media."""
import argparse
from hashlib import sha256
import json
from pathlib import Path
import subprocess
import sys
from zipfile import ZipFile

from PIL import Image, ImageChops

SIZE = (168, 168)
FPS = 24
PERIOD_MS = 3000
FRAME_COUNT = FPS * PERIOD_MS // 1000
PLANETS = ("mercury", "venus", "mars", "jupiter", "saturn", "uranus", "neptune")


def write_json(path, data):
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def difference(a, b):
    return sum((index % 256) * count for index, count in enumerate(ImageChops.difference(a, b).histogram()))


def verify_planet(folder):
    doc = json.loads((folder / "sheet.json").read_text(encoding="utf-8"))
    meta = doc["meta"]["vfxgen"]
    assert meta["anchor"] == {"x": 84, "y": 84} and meta["loop"]
    tiles = doc["frames"]
    assert len(tiles) == FRAME_COUNT and sum(tile["duration"] for tile in tiles) == PERIOD_MS
    paths = [folder / t["filename"] for t in tiles]
    assert paths == sorted((folder / "frames").glob("*.png"))
    images = []
    for path in paths:
        with Image.open(path) as image:
            assert image.size == SIZE and image.mode == "RGBA", path
            assert image.getchannel("A").getextrema() == (0, 255), path
            images.append(image.copy())
    assert len({sha256(i.tobytes()).digest() for i in images}) == FRAME_COUNT
    alpha = images[0].getchannel("A")
    assert all(i.getchannel("A") == alpha for i in images)
    left, top, right, bottom = alpha.getbbox()
    assert min(left, top, SIZE[0] - right, SIZE[1] - bottom) >= 3
    motion_before = difference(images[-2], images[-1])
    seam = difference(images[-1], images[0])
    motion_after = difference(images[0], images[1])
    seam_ratio = seam / ((motion_before + motion_after) / 2)
    assert .82 <= seam_ratio <= 1.18, (folder.name, motion_before, seam, motion_after)
    assert difference(images[0], images[FRAME_COUNT // 3]) > 8000, folder.name
    print(f"{folder.name:8}: {len(images)} distinct frames, alpha bounds {alpha.getbbox()}, seam/nearby motion {seam_ratio:.3f}",
          flush=True)
    durations = [{"file": t["filename"], "duration_ms": t["duration"]} for t in tiles]
    return paths, images, durations


def preview(path, images):
    rgb = []
    for frame in images:
        dark = Image.new("RGBA", SIZE, "#101825")
        dark.alpha_composite(frame)
        rgb.append(dark.convert("RGB"))
    contact = Image.new("RGB", (168 * 4, 168 * 2))
    for i in range(8):
        contact.paste(rgb[i * FRAME_COUNT // 8], (168 * (i % 4), 168 * (i // 4)))
    palette = contact.quantize(colors=256, method=Image.Quantize.MEDIANCUT)
    frames = [f.quantize(palette=palette, dither=Image.Dither.NONE) for f in rgb]
    times = [10 * (round((i+1)*(PERIOD_MS/10)/FRAME_COUNT) - round(i*(PERIOD_MS/10)/FRAME_COUNT)) for i in range(FRAME_COUNT)]
    frames[0].save(path, save_all=True, append_images=frames[1:], loop=0, duration=times, optimize=True)
    with Image.open(path) as gif:
        assert gif.size == SIZE and gif.n_frames == FRAME_COUNT and gif.info["loop"] == 0
        elapsed = 0
        for index in range(gif.n_frames):
            gif.seek(index)
            elapsed += gif.info["duration"]
        assert elapsed == PERIOD_MS


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("rendered", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--qa-script", type=Path, required=True)
    args = parser.parse_args()
    staging = args.rendered / "package"
    staging.mkdir(exist_ok=True)
    work = [(key, *verify_planet(args.rendered / key)) for key in PLANETS]
    for key, paths, images, timings in work:
        reports = []
        for i in range(0, len(paths), 36):
            check = subprocess.run([sys.executable, str(args.qa_script), *map(str, paths[i:i+36]),
                                    "--expect-size", "168x168", "--require-alpha", "--max-colors", "28000", "--json"],
                                   check=True, capture_output=True)
            reports.extend(json.loads(check.stdout)["assets"])
        write_json(staging / f"{key}-asset-report.json", {"ok": True, "assets": reports})
        preview(staging / f"{key}.gif", images)
        write_json(staging / f"{key}-frames.json", {"size": SIZE, "anchor": (84, 84), "loop": True, "fps": FPS,
                                                   "duration_ms": PERIOD_MS, "frames": timings})

    args.output.mkdir(exist_ok=True)
    package = staging / "solar-planet-loops-168.zip"
    with ZipFile(package, "w") as archive:
        for key, paths, _, _ in work:
            for path in paths:
                archive.write(path, f"{key}/frames/{path.name}")
            archive.write(staging / f"{key}-frames.json", f"{key}/frames.json")
        archive.write(args.output / "CREDITS.txt", "CREDITS.txt")
    with ZipFile(package) as archive:
        assert archive.testzip() is None and len(archive.namelist()) == 7 * (FRAME_COUNT + 1) + 1
    for key in PLANETS:
        (staging / f"{key}.gif").replace(args.output / f"{key}.gif")
    package.replace(args.output / package.name)


if __name__ == "__main__":
    main()
