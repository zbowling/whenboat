"""Builds every tile, packs it, and splits the map around them. Usage: make.py WORK [area-i-j ...]

WORK/data holds the maps (maps.py) and WORK/scans the laser scans (fetch.py); both are downloaded when missing. Name tiles
to build only those. The packed files go to web/brand/bay/tiles. Needs gltfpack 1.x on the PATH, or in GLTFPACK."""
import hashlib, json, os, subprocess, sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import numpy as np, shapely as sh
from scipy import ndimage as nd
import build, frame as f

HERE = Path(__file__).parent
BAY = HERE.parents[4] / "web/brand/bay"
PACK = [os.environ.get("GLTFPACK", "gltfpack"), "-cc", "-mi", "-vn", "8", "-vc", "16", "-vp"]
LEAST = 200  # square metres of land or pier that make a tile


def run(name, *args):
    subprocess.run([sys.executable, HERE / name, *map(str, args)], check=True)


def tiles(maps, spec):
    """The tiles of an area that have land or piers, as far inland as it reaches, without gaps or lone corners."""
    a, b, c, d = spec["box"]
    solid = sh.union_all([maps.land, *maps.piers]).difference(maps.beyond)
    inland = spec.get("shore", 99) * f.SIDE * f.SCALE
    squares = {(i, j): sh.box(*f.bounds(i, j)) for i in range(a, c) for j in range(b, d)}
    some = {k for k, q in squares.items() if solid.intersection(q).area > LEAST}
    near = np.zeros((c - a + 4, d - b + 4), bool)
    for i, j in some:
        near[i - a + 2, j - b + 2] = squares[i, j].distance(maps.sea) < inland
    near = nd.binary_closing(near, np.ones((4, 4)))
    return [(i, j) for i, j in squares if (i, j) in some and near[i - a + 2, j - b + 2]]


def sides(maps, spots, built):
    """The sides of an area's tiles beyond which the land goes on without tiles."""
    s = f.SIDE * f.SCALE
    for i, j in spots:
        a, b, c, d = i * s, j * s, (i + 1) * s, (j + 1) * s
        for beside, line in (((i - 1, j), (a, b, a, d)), ((i + 1, j), (c, b, c, d)), ((i, j - 1), (a, b, c, b)), ((i, j + 1), (a, d, c, d))):
            line = sh.LineString([line[:2], line[2:]])
            if beside not in built and line.intersection(maps.whole).length > 20:
                yield line
    own = sh.union_all([sh.box(*f.bounds(i, j)) for i, j in spots])
    yield from (q for q in sh.get_parts(maps.beyond.boundary.intersection(own).intersection(maps.land)) if q.length > 20)


def inland(data):
    """The tiles of each area, and where the land goes on without any. Writes the second for build.py."""
    areas = {area: build.Area(data, area) for area in f.AREAS}
    spots = {area: tiles(areas[area], f.AREAS[area]) for area in areas}
    built = {k for some in spots.values() for k in some}
    lines = [line for area in areas for line in sides(areas[area], spots[area], built)]
    (data / "inland.wkt").write_text(sh.MultiLineString(lines).wkt)
    return spots


def pack(path, to):
    """Packs a model. A close one gets a hash of what's in it in its name, which goes in close.json."""
    close = not path.stem.endswith(("near", "far", "bridge"))
    made = to / path.name
    subprocess.run([*PACK, "14" if path.stem.endswith(("near", "far")) else "16", "-i", path, "-o", made], check=True, stdout=subprocess.DEVNULL)
    if not close:
        return None
    mark = hashlib.sha256(made.read_bytes()).hexdigest()[:12]
    for old in to.glob(f"{path.stem}.*.glb"):
        old.unlink()
    made.rename(to / f"{path.stem}.{mark}.glb")
    return path.stem, mark


def main(work, only):
    data, scans, out = work / "data", work / "scans", work / "out"
    if not data.exists():
        run("maps.py", data)
    if any(not (data / f"facts-{area}.json").exists() for area in f.AREAS):
        run("facts.py", data)
    scans.mkdir(exist_ok=True)
    out.mkdir(exist_ok=True)
    jobs = []
    for area, spots in inland(data).items():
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
        files = [p for a, i, j in jobs for p in out.glob(f"{a}-{i}-{j}.*.glb") if ".mass." not in p.name] + [out / "bridge.glb"]
        marks = dict(filter(None, pool.map(lambda p: pack(p, BAY / "tiles"), files)))
    index = BAY / "tiles/close.json"
    marks = {**(json.loads(index.read_text()) if index.exists() else {}), **marks}
    index.write_text(json.dumps(dict(sorted(marks.items())), indent=0) + "\n")
    run("split.py", BAY / "bay.glb", out, BAY / "tiles")
    run("blocks.py", out, BAY / "tiles")
    print(len(jobs), "tiles,", len(json.loads((BAY / "tiles/tiles.json").read_text())["tiles"]), "in the map")


if __name__ == "__main__":
    main(Path(sys.argv[1]), sys.argv[2:])
