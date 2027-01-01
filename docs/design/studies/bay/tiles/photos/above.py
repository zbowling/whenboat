"""Takes one picture of a tile from straight above, to lay over a much simpler model of it when the map is zoomed out.

above.py TILES TILE OUT [pixels=1024] [share=0.2]

TILES has a tile as build.py wrote it. OUT gets TILE.webp, and TILE.far.glb: the far model with `share` of its triangles and no
colors. A point of the model takes its color from the picture at the same x and z, and a wall from 2 m inside its roof.
TILE.json has the picture's corner and width. Nothing on the map reads these files: README.md has what a trial showed."""
import json, os, struct, subprocess, sys
from pathlib import Path
import cv2, numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
import blocks
from shapes import glb

FINE = 2  # pixels drawn for each one kept


def whole(path):
    """All of a model's triangles, with its trees in their places."""
    data = path.read_bytes()
    doc, arrays = json.loads(data[20:20 + struct.unpack_from("<I", data, 12)[0]]), list(blocks.read(path))
    out, start = ([], [], [], []), 0
    for node in doc["nodes"]:
        p, n, c, i = arrays[node["mesh"] * 4:node["mesh"] * 4 + 4]
        if "scale" in node:
            turn = 2 * np.arctan2(node["rotation"][1], node["rotation"][3])
            m = np.array([[np.cos(turn), 0, np.sin(turn)], [0, 1, 0], [-np.sin(turn), 0, np.cos(turn)]])
            p, n = p * node["scale"] @ m.T + node["translation"], n / node["scale"] @ m.T
            n /= np.linalg.norm(n, axis=1)[:, None]
        for some, a in zip(out, (p, n, c, i + start)):
            some.append(a)
        start += len(p)
    return [np.concatenate(a).astype(kind) for a, kind in zip(out, ("f4", "f4", "f4", "u4"))]


def main(tiles, name, out, *rest):
    facts = dict(pixels="1024", share="0.2") | dict(a.split("=", 1) for a in rest)
    tiles, out, size = Path(tiles), Path(out), int(facts["pixels"])
    out.mkdir(parents=True, exist_ok=True)
    p, n, c, i = whole(tiles / f"{name}.near.glb")
    i = i.reshape(-1, 3)
    i = i[n[i].mean(1)[:, 1] > .2]
    i = i[np.argsort(p[i][:, :, 1].max(1))]  # the highest last
    low = p[:, [0, 2]].min(0)
    wide = float((p[:, [0, 2]].max(0) - low).max())
    spots = ((p[i][:, :, [0, 2]] - low) / wide * size * FINE * 16).round().astype(np.int32)
    light = c[i].mean(1).clip(0, 1)
    color = (np.where(light <= .0031308, light * 12.92, 1.055 * light.clip(1e-9) ** (1 / 2.4) - .055) * 255).round()
    picture = np.zeros((size * FINE, size * FINE, 3), "u1")
    for q, paint in zip(spots, color):  # places in sixteenths of a pixel, which the 4 says
        cv2.fillConvexPoly(picture, q, paint[::-1].tolist(), cv2.LINE_8, 4)
    cv2.imwrite(str(out / f"{name}.webp"), cv2.resize(picture, (size, size), interpolation=cv2.INTER_AREA), [cv2.IMWRITE_WEBP_QUALITY, 75])
    (out / f"{name}.json").write_text(json.dumps(dict(corner=low.tolist(), wide=wide)) + "\n")
    p, n, c, i = blocks.read(tiles / f"{name}.far.glb")
    raw = out / "raw.glb"
    glb(raw, [[p, n, np.ones_like(c), i]], [{"mesh": 0, "name": "tile"}])
    subprocess.run([os.environ.get("GLTFPACK", "gltfpack"), "-cc", "-vn", "8", "-vp", "14", "-si", str(float(facts["share"])), "-sa", "-sp", "-i", raw, "-o", out / f"{name}.far.glb"],
                   check=True, stdout=subprocess.DEVNULL)
    raw.unlink()
    for file in (f"{name}.webp", f"{name}.far.glb"):
        print(f"{file}: {(out / file).stat().st_size // 1000} KB")


if __name__ == "__main__":
    if len(sys.argv) < 4:
        sys.exit(__doc__)
    main(*sys.argv[1:])
