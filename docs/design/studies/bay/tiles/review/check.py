"""Builds the tiles one landmark stands on, measures it against the laser scan, and takes its pictures beside the scan's and the aerial photo.
Usage: check.py WORK NAME OUT

OUT/score.json has the measurements, and OUT/sheet.jpg the pictures: the model on the map, the scan in the photo's colors from
the same sides, then the site from above in both, and the model as a rider sees it. The night picture looks straight at
the front. A site longer than 120 m gets close pictures along it in OUT/close.jpg. Nothing in the repository changes."""
import json, math, os, socket, subprocess, sys, time
from pathlib import Path
import numpy as np, shapely as sh
from PIL import Image, ImageDraw
from scipy import ndimage as nd
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
import build, frame as f, landmarks
from shapes import Mesh, glb

NEAR_MOST, FAR_MOST = 9000, 900  # triangles
CELL = .5
SIDES = (20, 110, 200, 290)  # the compass directions the pictures look in


def scan(region, mark, edge):
    """The scan around a landmark: metres east, north, ground, top and the photo's color of each cell."""
    x0, y0, x1, y1 = mark.site.buffer(edge).bounds
    x, y = np.meshgrid(np.arange(x0, x1, CELL) + CELL / 2, np.arange(y0, y1, CELL) + CELL / 2)
    flat = x.ravel(), y.ravel()
    ground = np.nan_to_num(region.pick(*flat, lambda g, a, b: g.ground(a, b)), nan=0)
    top = np.nan_to_num(region.pick(*flat, lambda g, a, b: g.sample("solid", a, b, 0)), nan=0)
    color = np.stack([region.pick(*flat, lambda g, a, b, k=k: g.color(a, b)[:, k]) for k in range(3)], 1)
    return x, y, ground.reshape(x.shape), top.reshape(x.shape), np.nan_to_num(color).reshape(*x.shape, 3)


def above(tri, x, y):
    """The highest of the triangles over each cell, or nan."""
    out = np.full(x.shape, np.nan)
    x0, y0 = x[0, 0], y[0, 0]
    for t in tri:
        c0, r0 = np.floor((t[:, :2].min(0) - (x0, y0)) / CELL).astype(int)
        c1, r1 = np.ceil((t[:, :2].max(0) - (x0, y0)) / CELL).astype(int) + 1
        c0, r0, c1, r1 = max(c0, 0), max(r0, 0), min(c1, x.shape[1]), min(r1, x.shape[0])
        a, b, c = t
        d = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
        if c0 >= c1 or r0 >= r1 or abs(d) < 1e-6:
            continue
        px, py = x[r0:r1, c0:c1], y[r0:r1, c0:c1]
        u = ((b[1] - c[1]) * (px - c[0]) + (c[0] - b[0]) * (py - c[1])) / d
        v = ((c[1] - a[1]) * (px - c[0]) + (a[0] - c[0]) * (py - c[1])) / d
        z = np.where((u >= -.01) & (v >= -.01) & (u + v <= 1.01), u * a[2] + v * b[2] + (1 - u - v) * c[2], np.nan)
        out[r0:r1, c0:c1] = np.fmax(out[r0:r1, c0:c1], z)
    return out


def loose(tri):
    """Pieces that touch neither the ground nor another piece's box."""
    flat = np.round(tri.reshape(-1, 3) * 200).astype("i8")
    corner = np.unique(flat, axis=0, return_inverse=True)[1].reshape(-1, 3)
    n = corner.max() + 1
    link = coo_matrix((np.ones(len(corner) * 2), (corner[:, [0, 1]].T.ravel(), corner[:, [1, 2]].T.ravel())), (n, n))
    piece = connected_components(link, False)[1][corner[:, 0]]
    ids = np.unique(piece)
    low = np.array([tri[piece == k].min((0, 1)) for k in ids]) - .25
    high = np.array([tri[piece == k].max((0, 1)) for k in ids]) + .25
    held = low[:, 2] < .3
    while True:
        more = held | np.array([(held & (low < high[k]).all(1) & (high > low[k]).all(1)).any() for k in range(len(ids))])
        if (more == held).all():
            return [[round(float(v), 1) for v in (low[k] + high[k]) / 2] for k in np.flatnonzero(~held)][:12], int((~held).sum())
        held = more


def measure(world, region, mark, height):
    near, far = Mesh(), Mesh()
    mark.draw(near, height, False)
    mark.draw(far, height, True)
    tri = np.concatenate(near.p).reshape(-1, 3, 3)
    foot = float(np.min(height(*np.asarray(sh.segmentize(mark.site.exterior, 5).coords).T)))
    metres = np.dstack([tri[..., :2], (tri[..., 2] - foot) * f.SCALE / f.TALL])
    x, y, ground, top, _ = scan(region, mark, 6)
    inside = sh.contains_xy(mark.site, x, y)
    level = float(np.percentile(ground[inside], 2))
    real = np.where(inside, nd.median_filter(top, 3) - level, 0)
    drawn = np.nan_to_num(above(metres, x, y), nan=0)
    step = (ground - level) + 2.2
    a, b = (real > step) & inside, drawn > 2.2
    both = a & b
    roads = sh.union_all([r[0].buffer(r[1] / 2) for r in world.roads if r[0].distance(mark.site) < 5])
    shape = sh.union_all([q for q in sh.polygons(np.concatenate([metres[..., :2], metres[:, :1, :2]], 1)) if q.is_valid and q.area > .01])
    spots, count = loose(np.dstack([metres[..., 0] - mark.x, metres[..., 1] - mark.y, metres[..., 2]]))
    score = dict(
        triangles=len(tri), far_triangles=sum(map(len, far.p)) // 3,
        height=round(float(metres[..., 2].max()), 1), scan_height=round(float(np.max(real[a])) if a.any() else 0, 1),
        footprint_match=round(float(both.sum() / max(1, (a | b).sum())), 3),
        height_error=round(float(np.abs(real - drawn)[both].mean()) if both.any() else 99, 2),
        outside_site=round(float(shape.difference(mark.site.buffer(1)).area), 1),
        on_streets=round(float(shape.intersection(roads).area), 1),
        loose_pieces=count, loose_at=spots, below_ground=round(float(-min(0, metres[..., 2].min())), 1))
    wrong = []
    for bad, say in ((score["triangles"] > NEAR_MOST, f"more than {NEAR_MOST} triangles"),
                     (score["far_triangles"] > FAR_MOST, f"more than {FAR_MOST} triangles from afar"),
                     (score["footprint_match"] < .8, "the footprint covers less than 80% of the scan's"),
                     (abs(score["height"] - score["scan_height"]) > max(2.5, .08 * score["scan_height"]), "the height is off the scan's; thin spires and masts may be missing from the scan"),
                     (score["height_error"] > 2.5, "roofs are more than 2.5 m off on average"),
                     (score["outside_site"] > 5, "it reaches outside SITE"), (score["on_streets"] > 15, "it stands on a street"),
                     (count > 0, "pieces hang in the air"), (score["below_ground"] > 3, "it goes deep under the ground")):
        if bad:
            wrong.append(say)
    score["wrong"] = wrong
    return score


def surface(region, mark, path):
    """The scan as a surface in the photo's colors, placed as the map is."""
    x, y, ground, top, color = scan(region, mark, 25)
    base = float(np.percentile(ground[sh.contains_xy(mark.site, x, y)], 2))
    top = nd.median_filter(top, 3)
    z = (np.maximum(top, base - 2) - base) * f.TALL / f.SCALE
    p = np.stack([(x - mark.x) / f.SCALE, z, -(y - mark.y) / f.SCALE], -1).reshape(-1, 3).astype("f4")
    r, c = np.indices((x.shape[0] - 1, x.shape[1] - 1)).reshape(2, -1)
    w = x.shape[1]
    a = r * w + c
    index = np.stack([a, a + 1, a + w + 1, a, a + w + 1, a + w], 1).ravel().astype("u4")
    n = np.stack([-np.gradient(z, axis=1), np.full(z.shape, CELL / f.SCALE), np.gradient(z, axis=0)], -1).reshape(-1, 3)
    n /= np.linalg.norm(n, axis=1)[:, None]
    glb(path, [(p, n.astype("f4"), (np.clip(color * 1.25, 0, 1) ** 2.2).reshape(-1, 3).astype("f4"), index)], [{"mesh": 0, "name": "scan"}])


def pictures(mark, name, built, height, out, tall):
    port = next(s.getsockname()[1] for s in [socket.socket()] if not s.bind(("127.0.0.1", 0)))
    web = HERE.parents[5] / "web"
    env = dict(os.environ, REVIEW_CACHE=str(out / "cache"))
    serve = subprocess.Popen(["node", web / "node_modules/vite/bin/vite.js", "-c", HERE / "vite.config.mjs", "--port", str(port), "--strictPort", "--host", "127.0.0.1"],
                             env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        for _ in range(100):
            with socket.socket() as s:
                if s.connect_ex(("127.0.0.1", port)) == 0:
                    break
            time.sleep(.1)
        x0, y0, x1, y1 = mark.site.bounds
        middle = ((x0 + x1) / 2 / f.SCALE, (y0 + y1) / 2 / f.SCALE)
        wide = max(math.hypot(x1 - x0, y1 - y0) * .62, tall * .95) / f.SCALE
        foot = float(height(np.array([mark.x]), np.array([mark.y]))[0])
        up = min(tall * f.TALL / f.SCALE * .4, wide)
        w, h = 700, 560
        here = f"x={middle[0]:.6f}&z={-middle[1]:.6f}&w={w}&h={h}"
        there = f"x={middle[0] - mark.x / f.SCALE:.6f}&z={-(middle[1] - mark.y / f.SCALE):.6f}&w={w}&h={h}&glb=/@fs{out / 'scan.glb'}"
        tiles = {f"{t}.{d}": str(out / f"{t}.{d}.glb") for t in built for d in ("near", "far")}
        jobs, zoom = [], 1 / wide
        for k, look in enumerate(SIDES):
            jobs += [dict(query=f"{here}&y={foot + up:.6f}&zoom={zoom:.1f}&look={look}&tilt=28", out=str(out / f"model-{k}.png"), tiles=tiles),
                     dict(query=f"{there}&y={up:.6f}&zoom={zoom:.1f}&look={look}&tilt=28", out=str(out / f"scan-{k}.png"))]
        jobs += [dict(query=f"{here}&y={foot:.6f}&zoom={zoom:.1f}&look=0&tilt=90", out=str(out / "model-top.png"), tiles=tiles),
                 dict(query=f"{there}&zoom={zoom:.1f}&look=0&tilt=90", out=str(out / "scan-top.png")),
                 dict(query=f"{here}&y={foot:.6f}&zoom={zoom / 3:.1f}&look=235&tilt=35", out=str(out / "model-map.png"), tiles=tiles),
                 dict(query=f"{here}&y={foot + up:.6f}&zoom={zoom * 1.3:.1f}&look={-mark.turn % 360:.1f}&tilt=16&light=night", out=str(out / "model-night.png"), tiles=tiles)]
        r = np.asarray(mark.site.minimum_rotated_rectangle.exterior.coords)
        ends = sorted(((r[k] + r[k + 1]) / 2 for k in range(4)), key=lambda p: -np.hypot(*(p - r[:4].mean(0))))[:2]
        long = math.dist(*ends)
        close = [f"close-{k}" for k in range(6)] if long > 120 else []
        for k, n in enumerate(close):
            p = (ends[0] + (ends[1] - ends[0]) * ((k // 2) + .5) / 3) / f.SCALE
            look = math.degrees(math.atan2(*(ends[1] - ends[0]))) + (55 if k % 2 else -55)
            jobs.append(dict(query=f"x={p[0]:.6f}&z={-p[1]:.6f}&y={foot:.6f}&w={w}&h={h}&zoom={f.SCALE * 4 / long:.1f}&look={look:.1f}&tilt=40",
                             out=str(out / f"{n}.png"), tiles=tiles))
        (out / "jobs.json").write_text(json.dumps(jobs))
        subprocess.run(["node", HERE / "shoot.mjs", str(port), out / "jobs.json"], check=True)
    finally:
        serve.terminate()
        serve.wait()
    sheet = Image.new("RGB", (4 * w, 3 * h), "white")
    rows = [[f"model-{k}" for k in range(4)], [f"scan-{k}" for k in range(4)], ["model-top", "scan-top", "model-map", "model-night"]]
    for r, row in enumerate(rows):
        for c, n in enumerate(row):
            sheet.paste(Image.open(out / f"{n}.png").convert("RGB").resize((w, h)), (c * w, r * h))
            label = n if r == 2 else f"{n.split('-')[0]}, looking {SIDES[c]}\u00b0"
            ImageDraw.Draw(sheet).text((c * w + 10, r * h + 8), label, fill="black", font_size=22, stroke_width=3, stroke_fill="white")
    sheet.save(out / "sheet.jpg", quality=88)
    if close:
        sheet = Image.new("RGB", (3 * w, 2 * h))
        for k, n in enumerate(close):
            sheet.paste(Image.open(out / f"{n}.png").convert("RGB").resize((w, h)), (k // 2 * w, k % 2 * h))
        sheet.save(out / "close.jpg", quality=88)


def main(work, name, out):
    out = out.resolve()
    out.mkdir(parents=True, exist_ok=True)
    landmarks.only = [name]
    mark = landmarks.Landmark(name)
    s = f.SIDE * f.SCALE
    i, j = int(mark.x // s), int(mark.y // s)
    area = next(a for a, spec in f.AREAS.items() if spec["box"][0] <= i < spec["box"][2] and spec["box"][1] <= j < spec["box"][3])
    region = build.Region(work / "scans", area, ("ground", "deck", "solid", "photo"))
    world = build.Area(work / "data", area, region)

    def height(x, y):
        x, y = np.asarray(x, "f8"), np.asarray(y, "f8")
        return f.stand(x, y, region.ground(x, y), region.base(x, y))
    score = measure(world, region, mark, height)
    a, b, c, d = (int(v // s) for v in mark.site.bounds)
    around = [(p, q) for p in range(a, c + 1) for q in range(b, d + 1) if (work / "scans" / f"{area}-{p}-{q}.npz").exists()]
    high = build.Highways(world.high, region)
    for p, q in around:
        build.tile(world, high, work / "scans", out, area, p, q)
    surface(region, mark, out / "scan.glb")
    pictures(mark, name, [f"{area}-{p}-{q}" for p, q in around], height, out, max(score["scan_height"], score["height"]))
    (out / "score.json").write_text(json.dumps(score, indent=1))
    print(json.dumps(score, indent=1))


if __name__ == "__main__":
    main(Path(sys.argv[1]).resolve(), sys.argv[2], Path(sys.argv[3]))
