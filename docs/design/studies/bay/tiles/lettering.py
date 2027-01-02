"""Draw the masks used by the wall shader. Slots stay stable across map revisions."""
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFont

BAY = Path(__file__).resolve().parents[5] / "web/brand/bay"
FONTS = Path("/System/Library/Fonts/Supplemental")
SERIF, BOLD, SLANT = "Georgia", "Arial Bold", "Arial Bold Italic"
LETTERS = [
    ("WESCAFE", SERIF),
    ("PHNOM PENH HOUSE", "Impact"),
    ("ALAMEDA PIZZA", BOLD),
    ("INTERNATIONAL CHI INSTITUTE", BOLD),
    ("KUNG FU", SLANT),
    ("DIM SUM", BOLD),
    ("CAMBODIAN CUISINE", BOLD),
    ("功夫", "STHeiti Medium"),
    ("CALAFIA TAQUERIA", BOLD),
    ("Garden Cleaners", BOLD),
    ("BUREAU", BOLD),
    ("CrepeHaven", BOLD),
]


def build():
    image = Image.new("L", (1024, 512))
    assert len(LETTERS) <= 28
    for i, (words, face) in enumerate(LETTERS):
        path = FONTS / (face + ".ttf") if face != "STHeiti Medium" else FONTS.parent / (face + ".ttc")
        font = ImageFont.truetype(str(path), 180)
        l, t, r, b = font.getbbox(words)
        mask = Image.new("L", (r - l, b - t))
        ImageDraw.Draw(mask).text((-l, -t), words, fill=255, font=font)
        image.paste(mask.resize((228, 46), Image.Resampling.LANCZOS), (i % 4 * 256 + 14, i // 4 * 64 + 9))
    # The final row repeats every four metres by one metre. Match the mean
    # brightness of the paint at a distance.
    y, x = np.indices((64, 256))
    rng = np.random.default_rng(17)
    grain = rng.normal(0, 1, x.shape)
    boards = 9 * (y % 16) - 65 - 96 * (y % 16 == 0) + grain * 5
    plaster = grain * 38 + np.roll(grain, 1, 0) * 15
    lap = (x + y // 16 * 8) % 256
    shakes = boards * .75 + rng.normal(0, 28, (4, 16))[y // 16, lap // 16] - 80 * (lap % 16 == 0)
    run = (x + y // 8 * 8) % 256
    brick = np.where((run % 16 == 0) | (y % 8 == 0), 90,
                     rng.normal(-28, 28, (8, 16))[y // 8, run // 16] + grain * 10)
    for i, tile in enumerate((boards, plaster, shakes, brick)):
        mask = np.clip(tile - tile.mean() + 128, 0, 255).astype(np.uint8)
        image.paste(Image.fromarray(mask), (256 * i, 448))
    (BAY / "signs.bin").write_bytes(image.tobytes())


if __name__ == "__main__":
    build()
