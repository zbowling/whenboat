"""Builds every tile, packs it, and splits the map around them. Usage: make.py WORK [area-i-j ...]

WORK/data holds the maps (maps.py) and WORK/scans the laser scans (fetch.py); both are downloaded when missing. Name tiles
to build only those. The packed files go to web/brand/bay/tiles. Needs gltfpack 1.x on the PATH, or in GLTFPACK."""
import json, os, subprocess, sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import shapely as sh
import build, frame as f

HERE = Path(__file__).parent
BAY = HERE.parents[4] / "web/brand/bay"
PACK = [os.environ.get("GLTFPACK", "gltfpack"), "-cc", "-mi", "-vn", "8", "-vc", "16", "-vp"]
LEAST = 3000  # square metres of land or pier that make a tile


def run(name, *args):
    subprocess.run([sys.executable, HERE / name, *map(str, args)], check=True)


def main(work, only):
    data, scans, out = work / "data", work / "scans", work / "out"
    if not data.exists():
        run("maps.py", data)
    scans.mkdir(exist_ok=True)
    out.mkdir(exist_ok=True)
    jobs = []
    for area, spec in f.AREAS.items():
        a, b, c, d = spec["box"]
        maps = build.Area(data, area)
        solid = sh.union_all([maps.land, *maps.piers])
        inland = spec.get("shore", 99) * f.SIDE * f.SCALE
        squares = {(i, j): sh.box(*f.bounds(i, j)) for i in range(a, c) for j in range(b, d)}
        spots = [k for k, q in squares.items() if solid.intersection(q).area > LEAST and q.distance(maps.sea) < inland]
        jobs += [(area, i, j) for i, j in spots if not only or f"{area}-{i}-{j}" in only]
    with ThreadPoolExecutor(3) as pool:
        list(pool.map(lambda t: run("fetch.py", scans, *t), jobs))
    # A few tiles to a process: each reads the whole area's maps first.
    parts = []
    for area in f.AREAS:
        spots = [f"{i},{j}" for a, i, j in jobs if a == area]
        parts += [(area, spots[k::4]) for k in range(4) if spots[k::4]]
    with ThreadPoolExecutor(os.cpu_count()) as pool:
        list(pool.map(lambda p: run("build.py", data, scans, out, p[0], *p[1]), parts))
        run("bridge.py", out)
        (BAY / "tiles").mkdir(exist_ok=True)
        files = [out / f"{a}-{i}-{j}.{detail}.glb" for a, i, j in jobs for detail in ("near", "far")] + [out / "bridge.glb"]
        list(pool.map(lambda p: subprocess.run([*PACK, "16" if p.name == "bridge.glb" else "14", "-i", p, "-o", BAY / "tiles" / p.name], check=True, stdout=subprocess.DEVNULL), files))
    run("split.py", BAY / "bay.glb", out, BAY / "tiles")
    print(len(jobs), "tiles,", len(json.loads((BAY / "tiles/tiles.json").read_text())["tiles"]), "in the map")


if __name__ == "__main__":
    main(Path(sys.argv[1]), sys.argv[2:])
