"""Cuts out each place a check of squares.py's pictures flagged, for a second look. Usage: flags.py SHOTS ANSWERS OUT

SHOTS is the folder of squares.py. ANSWERS has one i,j.json for each square, as squares.md describes. OUT gets 001.jpg and on:
the aerial photo, the map of the same ground, and the map from the air. OUT/index.json has each place as x and z on the map."""
import json, sys
from pathlib import Path
from PIL import Image

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
import frame as f

SIZE = 460  # pixels


def crop(path, x, y, reach):
    im = Image.open(path)
    x, y = (min(max(v, reach), 1 - reach) for v in (x, y))
    return im.crop([round(im.width * v) for v in (x - reach, y - reach, x + reach, y + reach)]).resize((SIZE, SIZE))


def main(shots, answers, out):
    shots, answers, out = Path(shots), Path(answers), Path(out)
    out.mkdir(parents=True, exist_ok=True)
    index = []
    for file in sorted(answers.glob("*,*.json")):
        i, j = map(int, file.stem.split(","))
        here = shots / file.stem
        for flag in json.loads(file.read_text()):
            reach = min(.3, max(.14, flag["size"] * .75 + .05))
            sheet = Image.new("RGB", (SIZE * 3, SIZE), "white")
            placed = flag["tx"] is not None and flag["ty"] is not None
            if placed:
                for k, name in enumerate(("photo", "top")):
                    sheet.paste(crop(here / f"{name}.jpg", flag["tx"], flag["ty"], reach), (k * SIZE, 0))
            if flag["view"] not in ("top", "photo"):
                sheet.paste(crop(here / f"{flag['view']}.jpg", flag["x"], flag["y"], reach), (2 * SIZE, 0))
            name = f"{len(index) + 1:03}.jpg"
            sheet.save(out / name, quality=88)
            spot = dict(x=round((i + flag["tx"]) * f.SIDE, 4), z=round(-(j + 1 - flag["ty"]) * f.SIDE, 4)) if placed else dict(x=None, z=None)
            index.append(dict(picture=name, square=file.stem, **spot, kind=flag["kind"], what=flag["what"], sure=flag["sure"], bad=flag["bad"]))
    (out / "index.json").write_text(json.dumps(index, indent=1))
    print(len(index), "places")


if __name__ == "__main__":
    main(*sys.argv[1:4])
