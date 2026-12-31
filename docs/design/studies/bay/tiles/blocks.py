"""Merges the tiles by fours each way into blocks, simplified, for the view from farthest out. Usage: blocks.py OUT TILES

OUT has the tiles as build.py wrote them: the blocks are made from those with low buildings joined into masses. The blocks go in TILES, and their lists of tiles in its tiles.json, after split.py."""
import json, os, re, struct, subprocess, sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import numpy as np
import frame as f
from shapes import glb

ACROSS = 4
SHARE = .2  # of the triangles that stay
KINDS = {5126: "f4", 5125: "u4"}


def read(path):
    """The position, normal, color and index arrays of a model with one mesh."""
    data = path.read_bytes()
    size = struct.unpack_from("<I", data, 12)[0]
    doc = json.loads(data[20:20 + size])
    for a in doc["accessors"]:
        wide = 3 if a["type"] == "VEC3" else 1
        a = np.frombuffer(data, KINDS[a["componentType"]], a["count"] * wide, 28 + size + doc["bufferViews"][a["bufferView"]]["byteOffset"])
        yield a.reshape(-1, 3) if wide == 3 else a


def merge(name, members, middle, out, to):
    parts, start = [], 0
    for path, at in members:
        p, n, c, i = read(path)
        parts.append((p + np.array([at[0] - middle[0], 0, at[1] - middle[1]], "f4"), n, c, i + start))
        start += len(p)
    raw = out / f"{name}.glb"
    glb(raw, [[np.concatenate(k).astype(kind) for k, kind in zip(zip(*parts), ("f4", "f4", "f4", "u4"))]], [{"mesh": 0, "name": "tile"}])
    subprocess.run([os.environ.get("GLTFPACK", "gltfpack"), "-cc", "-vn", "8", "-vc", "8", "-vp", "14", "-si", str(SHARE), "-sa", "-sp",
                    "-i", raw, "-o", to / raw.name], check=True, stdout=subprocess.DEVNULL)
    raw.unlink()


def main(out, to):
    table = json.loads((to / "tiles.json").read_text())
    found = {}
    for number, t in enumerate(table["tiles"]):
        i, j = (int(v) for v in re.fullmatch(r"[a-z]+-(-?\d+)-(-?\d+)", t["name"]).groups())
        found.setdefault((i // ACROSS, j // ACROSS), []).append(number)
    blocks, jobs = [], []
    for (a, b), numbers in sorted(found.items()):
        middle = [round((a + .5) * ACROSS * f.SIDE, 6), round(-(b + .5) * ACROSS * f.SIDE, 6)]
        blocks.append(dict(name=f"block-{a}-{b}", at=middle, tiles=numbers))
        jobs.append((blocks[-1]["name"], [(out / f"{table['tiles'][n]['name']}.mass.glb", table["tiles"][n]["at"]) for n in numbers], middle, out, to))
    for old in to.glob("block-*.glb"):
        old.unlink()
    with ThreadPoolExecutor(os.cpu_count()) as pool:
        list(pool.map(lambda j: merge(*j), jobs))
    table["blocks"] = blocks
    (to / "tiles.json").write_text(json.dumps(table) + "\n")
    print(len(blocks), "blocks,", round(sum(p.stat().st_size for p in to.glob("block-*.glb")) / 1e6, 1), "MB")


if __name__ == "__main__":
    main(*map(Path, sys.argv[1:3]))
