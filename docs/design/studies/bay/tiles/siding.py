"""Match recorded materials to blank vertical faces after building the near map."""
import sys
from pathlib import Path

import numpy as np
import shapely as sh

import facades as walls
import frame as f
import homefronts
import landmarks

SKINS = ("boards", "stucco", "shingles", "brick")
MATERIALS = {"BRICK": "brick", "RED_BRICK": "brick", "STUCCO": "stucco", "PLASTER": "stucco",
             "SHINGLES": "shingles", "CLAPBOARD": "boards", "SIDING_BOARDS": "boards"}


def paint_matches(colors, color):
    # daylight.py darkens each corner independently in eight steps.
    swatches = (1 - .095 * np.arange(8)[:, None]) * walls.linear(color)
    return (np.abs(colors[:, :, None, :] - swatches).max(3).min(2) < .003).all(1)


def cover(name, file, part, places, save):
    path = walls.BAY / "tiles/fronts" / (name + ".bin")
    number, records, crc = walls.rows(path)
    p, normals, colors, faces, mark = walls.unpack(file, part)
    if mark != crc or len(number) != len(faces):
        raise ValueError(name)
    old = records[:, 2] == 254
    number[np.insert(old, 0, False)[number]] = 0
    number = np.cumsum(np.r_[False, ~old])[number]
    records = records[~old].tolist()
    ids = np.flatnonzero((number == 0) & (np.abs(normals[faces[:, 0], 1]) < .05))
    ids = ids[np.ptp(p[faces[ids], 1], axis=1) > .45]
    xy = p[faces[ids]][:, :, [0, 2]] * [1, -1]
    middle = xy.mean(1)
    tree = walls.cKDTree(middle)

    def apply(label, candidates, color, skin):
        triangles = ids[candidates]
        triangles = triangles[number[triangles] == 0]
        hit = triangles[paint_matches(colors[faces[triangles]], color)]
        if len(hit) < 2:
            return
        foot = round(p[faces[hit], 1].min() / walls.STEP)
        records.append([foot, 0, 254, 0, 0, SKINS.index(skin)])
        number[hit] = len(records)
        print(label, name, skin, len(hit))

    for i, home in enumerate(homefronts.load()):
        if home.get("skin") not in SKINS:
            continue
        center = np.array(f.table(*home["at"]))
        angle = np.radians(home["faces"])
        half = home["wide"] / 2 + .45
        near = np.asarray(tree.query_ball_point(center, half + 1), dtype=int)
        delta = xy[near] - center
        along = delta @ [-np.cos(angle), np.sin(angle)]
        depth = delta @ [np.sin(angle), np.cos(angle)]
        fits = (np.abs(along).max(1) <= half) & (np.abs(depth).max(1) < .32)
        apply(i, near[fits], home["wall"], home["skin"])

    for place in places:
        x, y = np.array([place.x, place.y]) + f.SCAN
        near = np.asarray(tree.query_ball_point([x, y], 120), dtype=int)
        if not len(near):
            continue
        inside = sh.contains_xy(place.site, *(middle[near] - f.SCAN).T)
        for key, skin in MATERIALS.items():
            color = getattr(place.code, key, None)
            if isinstance(color, str) and len(color) == 6:
                apply(place.name, near[inside], color, skin)
    if save:
        path.write_bytes(walls.packed(number, np.array(records, dtype=np.int64).reshape(-1, 6), crc))


if __name__ == "__main__":
    places = [landmarks.Landmark(n) for n in (Path(__file__).parent / "seen/shaded.txt").read_text().split()]
    for tile in walls.tiles():
        if tile[0] in sys.argv[1:]:
            cover(*tile, places, "--write" in sys.argv)
