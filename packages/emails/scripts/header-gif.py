# /// script
# dependencies = ["numpy", "pillow"]
# ///
"""Cut the GIF every email opens with from the animated link preview (og.mp4).

Run by hand (`bun run header`) after og.mp4 changes; needs ffmpeg and uv.
The GIF is committed. GIF, not MP4 or WebP: it is the one animation inboxes share.
"""
import subprocess
import tempfile
from pathlib import Path

import numpy as np
from PIL import Image

STATIC = Path(__file__).resolve().parents[3] / "apps/worker/static"
OUT = STATIC / "email-header.gif"
W, H = 864, 454  # 2x the 432x227 slot in src/header.ts
FPS = 12.5  # GIF delays are whole hundredths of a second: 8 of them
SKY_COLORS = 160
# Outlook on Windows may hold the first frame, so open on one with the underline drawn.
FIRST_FRAME_AT = 3.5

raw = subprocess.run(
    ["ffmpeg", "-v", "error", "-i", STATIC / "og.mp4", "-vf", f"fps={FPS},scale={W}:{H}:flags=lanczos",
     "-f", "rawvideo", "-pix_fmt", "rgb24", "-"],
    check=True, capture_output=True,
).stdout
frames = np.roll(np.frombuffer(raw, np.uint8).reshape(-1, H, W, 3), -round(FIRST_FRAME_AT * FPS), axis=0)

# H.264 noise flickers over a still sky and would be stored again in every frame: hold
# anything close to the median picture to exactly that picture.
plate = np.median(frames, axis=0).astype(np.uint8)
still = np.abs(frames.astype(np.int16) - plate).max(axis=3) < 14
frames = np.where(still[..., None], plate, frames)


def colours(pixels: np.ndarray, count: int) -> np.ndarray:
    strip = Image.fromarray(pixels.reshape(1, -1, 3))
    found = np.array(strip.quantize(count, method=Image.Quantize.MEDIANCUT).getpalette(), np.uint8).reshape(-1, 3)
    return found[:count]


# The cursors are a sliver of the picture, so a shared palette turns them sky-coloured:
# they get their own share. Slot 256 stays transparent, for pixels a frame leaves alone.
opaque = np.concatenate([colours(plate, SKY_COLORS), colours(frames[~still], 255 - SKY_COLORS)])
palette = np.zeros((256, 4), np.uint8)
palette[: len(opaque), :3] = opaque
palette[len(opaque) : 255, :3] = opaque[0]
palette[:255, 3] = 255

with tempfile.TemporaryDirectory() as tmp:
    Image.fromarray(palette.reshape(16, 16, 4)).save(f"{tmp}/palette.png")
    subprocess.run(
        ["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS),
         "-i", "-", "-i", f"{tmp}/palette.png", "-lavfi", "paletteuse=dither=none", "-loop", "0", OUT],
        check=True, input=frames.tobytes(),
    )
print(f"header-gif: {len(frames)} frames, {OUT.stat().st_size // 1024} KB")
