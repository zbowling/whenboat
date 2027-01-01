"""Ordinary homes from a drive, with one short look each: code flattens their fronts onto one sheet, a model fills in a line a home, and code draws it.

homes.py flat WORK AREA I,J OUT VIDEO [from=S] [to=S] [mount=D] [lean=D] [most=N]   sheets of fronts along a part of a drive, in seconds: OUT/sheet-N.jpg and OUT/homes.json
homes.py flat WORK AREA I,J OUT PHOTOS [most=N]                          the same from street.py's folder of public photos
homes.py read OUT MODEL [at=N]                                          asks a model for each sheet, N at once, and writes OUT/forms.json and what it cost
homes.py draw WORK AREA I,J OUT TILES                                   builds the square with those fronts in a scratch folder, TILES, and without them in TILES-before
homes.py show WORK AREA I,J OUT TILES [most=N] [blur=yes]               OUT/show.jpg: the photo, the map before and the map after, side by side.
                                                                        Blur people and vehicles in any picture that leaves the project

README.md beside this file has the form. Homes within 400 m of a drive's first and last point are left out: a drive often starts at somebody's home."""
import base64, json, math, os, pickle, subprocess, sys, tempfile, time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import cv2, numpy as np, shapely as sh

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE.parent), str(HERE), str(HERE.parent / "review")]
import buildings, frame as f, front, job

front.PX, front.OVER = 32, 2.5  # a home needs fewer pixels than a shop, and more around it: a camera's place is off by metres
AWAY = 400  # metres from a drive's ends
REACH = 32  # metres from the camera to a front, at most
CELL = 392, 344  # pixels for a home on a sheet
ACROSS, DOWN = 4, 3
ASK = """You read flattened street photos of home fronts for a 3D map. The sheet has up to 12 cells, each a numbered home seen straight on, with a ruler in metres: x along the bottom from the home's expected left end, z up the left side from the ground.
The camera's place is off by up to 3 m, so the home can sit to one side or look larger than the ruler says. First find the home that fills the middle of the cell.
Answer with one line of JSON for each home you can read and nothing else, no code fence:
{"n":1,"ends":[x0,x1],"foot":z,"top":z,"roof":"flat|gable|hip","wall":"rrggbb","trim":"rrggbb","parts":[["win",x0,x1,z0,z1],["door",x0,x1,z0,z1,"rrggbb"],["garage",x0,x1,z0,z1,"rrggbb"],["bay",x0,x1,z0,z1],["porch",x0,x1,z0,z1],["steps",x0,x1,z0,z1],["brick",x0,x1,z0,z1,"rrggbb"]]}
ends: where its walls really start and stop on the ruler. foot: z where the wall meets the ground. top: z of the eaves, or of a flat roof's edge.
parts: every window, door and garage door that you see, each in ruler metres, at most 16. An arched window is "arch" in place of "win". A bay stands out from the wall and includes its windows. A porch is the roof over a door, from its underside to its top. Put parts that a tree or car hides only where the rest of the front makes them certain.
Colors are the paint in sunlight, not in shade. Leave out a home whose front is mostly hidden or that you can't tell from its neighbor: a wrong line is worse than none."""


def built(work, area, square, out, tiles=None, change=None):
    """Runs build.py on one square. Without `tiles` it stops once it knows the buildings and returns them."""
    path = out / f"buildings-{area}-{square.replace(',', '-')}.pkl"
    if tiles is None and path.exists():
        return pickle.loads(path.read_bytes())
    code = ("import sys,runpy;sys.path[:0]=[{0!r},{1!r}];import homes;homes.hook({2!r},{3});sys.argv=['build.py',{4!r},{5!r},{6!r},{7!r},{8!r}];"
            "runpy.run_path({0!r}+'/build.py',run_name='__main__')").format(str(HERE.parent), str(HERE), str(path), repr(str(change)) if change else None, str(work / "data"), str(work / "scans"), str(tiles or out / "none"), area, square)
    (tiles or out / "none").mkdir(parents=True, exist_ok=True)
    if not (edge := work / "data/inland.wkt").exists():
        # Only make.py, with every area's maps, can tell where land goes on without tiles. This says nowhere near; make.py writes over it.
        edge.write_text("MULTILINESTRING ((900000 900000, 900100 900000))")
    done = subprocess.run([sys.executable, "-c", code], capture_output=True, text=True)
    if not path.exists() or done.returncode:
        sys.exit(done.stderr[-2000:])
    return pickle.loads(path.read_bytes()) if tiles is None else None


def hook(path, change):
    """Inside build.py: saves its buildings and stops, or draws the fronts that were read."""
    import close
    if change is None:
        def stop(world, grid, box, found, *rest):
            Path(path).write_bytes(pickle.dumps(found))
            os._exit(0)
        close.build = stop
        return
    told, plain_draw = {t["seed"]: t for t in json.loads(Path(change).read_text())}, buildings.draw

    def draw(m, b, plain=False):
        t = told.get(b["seed"])
        plain_draw(m, dict(b, side=t["wall"]) if t else b, plain)
        if t and not plain:
            dress(m, b, t)
    buildings.draw = draw
    import fronts
    plain_dress = fronts.dress

    def closer(m, put, b, kind, grid, level, over, facing, shops=()):
        if not (t := told.get(b["seed"])):
            return plain_dress(m, put, b, kind, grid, level, over, facing, shops)
        line = sh.LineString([t["a"], t["b"]]).buffer(2)
        # No windows by rule on the wall that was read, and no door by rule anywhere.
        return plain_dress(m, put, dict(b, side=t["wall"]), kind, grid, level, lambda b, x, y: np.where(sh.contains_xy(line, x, y), 999, over(b, x, y)), lambda *a: False, shops)
    fronts.dress = closer


def sides(b):
    """A building's walls as (left end, right end, foot, top), seen from outside."""
    import fronts
    for area, low, high, _ in fronts.pieces(b):
        ring = np.asarray(sh.orient_polygons(area).exterior.coords)[:, :2]
        for a, c in zip(ring[:-1], ring[1:]):
            if low < 1 and math.hypot(*(c - a)) > 3.5:
                yield a, c, high


def street_side(b, path, shapes):
    """The wall that the drive passes: the one nearest to it that faces it with nothing in between."""
    best = None
    for a, c, high in sides(b):
        middle, along = (a + c) / 2, (c - a) / np.linalg.norm(c - a)
        out = np.array([along[1], -along[0]])
        away = path - middle
        ahead = away @ out
        aside = abs(away @ along)
        ok = (ahead > 5) & (ahead < REACH) & (aside < 4)
        if not ok.any():
            continue
        k = np.flatnonzero(ok)[aside[ok].argmin()]
        line = sh.LineString([middle + out * .5, path[k]])
        if shapes.blocks(line):
            continue
        score = ahead[k] - .3 * np.linalg.norm(c - a)
        if best is None or score < best[0]:
            best = score, a, c, high, int(k)
    return best and best[1:]


def flat(work, area, square, out, source, *rest):
    facts = dict(a.split("=", 1) for a in rest)
    work, out, source = Path(work).resolve(), Path(out).resolve(), Path(source)
    out.mkdir(parents=True, exist_ok=True)
    job.scans(work, [(area, *map(int, square.split(",")))])
    found = [b for b in built(work, area, square, out) if b["kind"] in ("home", "flat") and b["outline"].area < 420 and b["top"] < 14]
    tree = sh.STRtree([b["outline"].buffer(-.5) for b in found])
    if source.is_dir():
        photos = json.loads((source / "photos.json").read_text())
        names = list(photos)
        path = np.array([[float(v) for v in f.table(*photos[n]["at"])] for n in names])
        drive = None
    else:
        import footage
        drive = footage.track(source)
        ends = np.array([[drive["x"][k], drive["y"][k]] for k in (0, -1)])
        ok = (drive["t"] >= float(facts.get("from", 0))) & (drive["t"] <= float(facts.get("to", 1e9)))
        path, when = np.column_stack([drive["x"], drive["y"]])[ok], drive["t"][ok]
    todo = []
    for b in found:
        if drive and np.linalg.norm(ends - b["middle"], axis=1).min() < AWAY:
            continue
        if side := street_side(b, path, TreeOf(tree, b["outline"])):
            a, c, high, k = side
            todo.append(dict(seed=b["seed"], a=[float(v) for v in a], b=[float(v) for v in c], tall=round(float(high), 2), k=k))
    todo.sort(key=lambda t: t["k"])
    todo = todo[:int(facts.get("most", 1000))]
    region, _ = job.ground(work, area)
    spot = lambda x, y: float(region.ground(np.array([x]), np.array([y]))[0])
    for t in todo:
        t["foot"] = spot(*(np.array(t["a"]) + t["b"]) / 2)

    def picture(t):
        a, b = np.array(t["a"]) + front.SHIFT, np.array(t["b"]) + front.SHIFT
        size = round((np.linalg.norm(b - a) + 2 * front.OVER) * front.PX), round((t["tall"] + front.OVER + 1.5) * front.PX)
        if drive:
            k = t["k"]
            at, middle = path[k], (np.array(t["a"]) + t["b"]) / 2
            look = math.degrees(math.atan2(*(middle - at)))
            away = np.linalg.norm(middle - at)
            fov = min(110, 2 * math.degrees(math.atan((np.linalg.norm(b - a) / 2 + 2) / away)) + 14)
            heading = np.degrees(np.interp(when[k], drive["t"], np.unwrap(np.radians(drive["heading"]))))
            up = math.degrees(math.atan2(t["tall"] / 2 - 2.2, away))
            with tempfile.TemporaryDirectory() as tmp:
                whole, kind = footage.frames(source, drive["told"], round(float(when[k]), 3), Path(tmp))
                im = footage.view(whole, kind, look - heading - float(facts.get("mount", 0)), up, fov, float(facts.get("lean", drive["lean"])))
            views = [(dict(at=f.degrees(*at), look=look, up=up, fov=fov, eye=2.2), im)]
        else:
            import street
            near, views = np.argsort(np.linalg.norm(path - (np.array(t["a"]) + t["b"]) / 2, axis=1))[:14], []
            for k in near:
                p = photos[names[k]]
                told = dict(at=p["at"], look=p["way"], up=0, fov=p.get("fov", street.FOV), eye=1.6)
                good = front.onto(told, (1600, 1200), a, b, t["tall"], t["foot"], spot)[1]
                views.append((good, told, names[k], p))
            good, told, name, p = max(views, key=lambda v: v[0])
            if good < .01:
                return None
            views = [(told, cv2.imread(str(street.fetch(source, name, p))))]
        told, im = views[0]
        m, good = front.onto(told, im.shape[1::-1], a, b, t["tall"], t["foot"], spot)
        return None if m is None else cv2.warpPerspective(im, m, size, flags=cv2.INTER_AREA | cv2.WARP_INVERSE_MAP)
    if drive:
        footage.W, footage.H = 1400, 1050
    began = time.time()
    with ThreadPoolExecutor(int(facts.get("at", 4))) as pool:
        made = list(pool.map(picture, todo))
    todo, made = zip(*[(t, im) for t, im in zip(todo, made) if im is not None]) if any(im is not None for im in made) else ((), ())
    for n, (t, im) in enumerate(zip(todo, made)):
        t["sheet"], t["n"] = n // (ACROSS * DOWN) + 1, n % (ACROSS * DOWN) + 1
        cv2.imwrite(str(out / f"home-{t['sheet']}-{t['n']}.png"), im)
    for s in range(1, len(todo) // (ACROSS * DOWN) + 2):
        mine = [(t, im) for t, im in zip(todo, made) if t["sheet"] == s]
        if mine:
            page = np.full((CELL[1] * math.ceil(len(mine) / ACROSS), CELL[0] * ACROSS, 3), 255, "u1")
            for t, im in mine:
                row, col = divmod(t["n"] - 1, ACROSS)
                put(page[row * CELL[1]:(row + 1) * CELL[1] - 4, col * CELL[0]:(col + 1) * CELL[0] - 4], im, t)
            cv2.imwrite(str(out / f"sheet-{s}.jpg"), page, [cv2.IMWRITE_JPEG_QUALITY, 88])
    (out / "homes.json").write_text(json.dumps(todo) + "\n")
    print(len(todo), "homes on", math.ceil(len(todo) / ACROSS / DOWN), "sheets,", round(time.time() - began), "s of cutting")


class TreeOf:
    """The other buildings than one."""
    def __init__(self, tree, mine):
        self.tree, self.mine = tree, mine

    def blocks(self, line):
        return any(self.tree.geometries[j].intersects(line) and not self.mine.contains(self.tree.geometries[j].centroid) for j in self.tree.query(line))


def put(cell, im, t):
    """A front in its cell, with its number and a ruler that stays readable."""
    k = min(cell.shape[1] / im.shape[1], cell.shape[0] / im.shape[0])
    im = cv2.resize(im, None, fx=k, fy=k, interpolation=cv2.INTER_AREA)
    h, w = im.shape[:2]
    px = front.PX * k
    for x in range(-1, int(w / px)):
        u = round((x + front.OVER) * px)
        cv2.line(im, (u, h - (8 if x % 2 else 14)), (u, h), (255, 255, 255), 1)
        if x % 2 == 0:
            front.mark(im, str(x), (u + 2, h - 3))
    for z in range(0, int(t["tall"] + 2)):
        v = round((t["tall"] + front.OVER - z) * px)
        cv2.line(im, (0, v), (8, v), (255, 255, 255), 1)
        if z % 2 == 0:
            front.mark(im, str(z), (10, v + 4))
    cv2.rectangle(im, (w - 34, 0), (w, 24), (0, 255, 255), -1)
    cv2.putText(im, str(t["n"]), (w - 31, 19), cv2.FONT_HERSHEY_SIMPLEX, .7, (0, 0, 0), 2, cv2.LINE_AA)
    cell[:h, :w] = im


def ask(path, model):
    """One question with one picture, without tools: returns the answer's lines and what was used."""
    told = dict(type="user", message=dict(role="user", content=[
        dict(type="image", source=dict(type="base64", media_type="image/jpeg", data=base64.b64encode(path.read_bytes()).decode())), dict(type="text", text="Read this sheet.")]))
    began = time.time()
    with tempfile.TemporaryDirectory() as empty:
        done = subprocess.run(["claude", "-p", "--model", model, "--system-prompt", ASK, "--tools", "", "--strict-mcp-config", "--setting-sources", "", "--no-session-persistence",
                               "--input-format", "stream-json", "--output-format", "stream-json", "--verbose"],
                              input=json.dumps(told) + "\n", capture_output=True, text=True, cwd=empty)
    last = [json.loads(line) for line in done.stdout.splitlines() if line.startswith("{")]
    last = next((r for r in reversed(last) if r.get("type") == "result"), None)
    if not last or last.get("is_error"):
        sys.exit(f"{path.name}: {(last or {}).get('result') or done.stderr[-500:] or done.stdout[-500:]}")
    lines = []
    for line in last["result"].splitlines():
        try:
            lines.append(json.loads(line))
        except ValueError:
            pass
    return lines, dict(last["usage"], seconds=round(time.time() - began, 1), dollars=last.get("total_cost_usd"))


def read(out, model, *rest):
    out, facts = Path(out).resolve(), dict(a.split("=", 1) for a in rest)
    homes = {(t["sheet"], t["n"]): t for t in json.loads((out / "homes.json").read_text())}
    pages = sorted({s for s, _ in homes})
    began = time.time()
    with ThreadPoolExecutor(int(facts.get("at", 8))) as pool:
        made = list(pool.map(lambda s: ask(out / f"sheet-{s}.jpg", model), pages))
    forms = []
    for s, (lines, _) in zip(pages, made):
        for told in lines:
            if (t := homes.get((s, told.get("n")))) and told.get("ends") and told["ends"][1] - told["ends"][0] > 2 and told.get("top", 0) - told.get("foot", 0) > 1.5:
                forms.append(dict(told, seed=t["seed"], a=t["a"], b=t["b"], tall=t["tall"], sheet=s))
    (out / "forms.json").write_text("[\n" + ",\n".join(json.dumps(t) for t in forms) + "\n]\n")
    keys = "input_tokens", "cache_creation_input_tokens", "cache_read_input_tokens", "output_tokens"
    used = {k: sum(u.get(k) or 0 for _, u in made) for k in keys}
    total = dict(model=model, sheets=len(pages), homes=len(homes), read=len(forms), **used, tokens=sum(used.values()), dollars=round(sum(u["dollars"] or 0 for _, u in made), 4), seconds=round(time.time() - began, 1))
    (out / "cost.json").write_text(json.dumps(total) + "\n")
    print(json.dumps(total))


def dress(m, b, t):
    """The parts of a front on the wall it was read for."""
    from landmarks import kit
    a, c = np.array(t["a"]), np.array(t["b"])
    foot = float(f.stand(*b["middle"], b["base"]))
    wall = kit.Wall(kit.Model(m, 0, 0, foot, 0), a, c)
    (x0, x1), low, top = t["ends"], t["foot"], t["top"]
    x = lambda v: min(1, max(0, (v - x0) / (x1 - x0))) * wall.long
    z = lambda v: max(0, (v - low) / (top - low)) * t["tall"]
    trim, paint = t.get("trim") or "f0ebe0", t["wall"]
    parts = sorted((p for p in t["parts"] if len(p) > 4), key=lambda p: p[0] not in ("brick", "bay"))
    bays = [(x(p[1]), x(p[2]), z(p[3]), z(p[4])) for p in parts if p[0] == "bay"]
    for kind, u0, u1, v0, v1, *color in parts:
        u0, u1, v0, v1 = x(u0), x(u1), z(v0), z(v1)
        color = color[0].lstrip("#") if color else trim
        if u1 - u0 < .2 or v1 - v0 < .15:
            continue
        if kind in ("win", "arch"):
            if any(p < (u0 + u1) / 2 < q and r < (v0 + v1) / 2 < s for p, q, r, s in bays):
                continue
            wall.windows(dict(frame=trim, arch=.5 * (u1 - u0) if kind == "arch" else 0), u0, u1, v0, min(v1, t["tall"] - .1), False)
        elif kind == "door":
            wall.flat(u0 - .12, u1 + .12, v0, v1 + .12, trim, 1)
            wall.flat(u0, u1, v0, v1, color, 2)
        elif kind == "garage":
            wall.flat(u0 - .12, u1 + .12, 0, v1 + .12, trim, 1)
            wall.flat(u0, u1, 0, v1, color, 2)
        elif kind == "bay":
            wall.bay(dict(color=paint, rows=max(1, round((v1 - v0) / 3)), n=2), u0, u1, v0, min(v1, t["tall"] - .1), False)
        elif kind == "porch":
            wall.block(u0, u1, v0, max(v1, v0 + .2), 1.4, trim)
        elif kind == "steps":
            n = max(1, min(6, round((v1 - v0) / .3)))
            for k in range(n):
                wall.block(u0, u1, -.3, (v1 - v0) * (k + 1) / n, .3 * (n - k) + .3, "cfc8b9")
        elif kind == "brick":
            wall.flat(u0, u1, v0, v1, color, .5)


def draw(work, area, square, out, tiles):
    work, out, tiles = (Path(p).resolve() for p in (work, out, tiles))
    clean = json.loads((out / "forms.json").read_text())
    for t in clean:
        for k in ("wall", "trim"):
            t[k] = (t.get(k) or "e3dccf").lstrip("#")
    (out / "clean.json").write_text(json.dumps(clean))
    (out / "none.json").write_text("[]")
    with ThreadPoolExecutor(2) as pool:
        list(pool.map(lambda a: built(work, area, square, out, *a), ((tiles, out / "clean.json"), (Path(f"{tiles}-before"), out / "none.json"))))
    print(len(clean), "fronts drawn")


def show(work, area, square, out, tiles, *rest):
    import footage, serve
    work, out, tiles = (Path(p).resolve() for p in (work, out, tiles))
    facts = dict(a.split("=", 1) for a in rest)
    most = int(facts.get("most", 8))
    forms, name = json.loads((out / "forms.json").read_text()), f"{area}-{square.replace(',', '-')}"
    forms = [forms[k] for k in np.unique(np.linspace(0, len(forms) - 1, most).astype(int))]
    (mine, stand), (_, was) = (serve.stand(folder, [name]) for folder in (tiles, Path(f"{tiles}-before")))
    _, height = job.ground(work, area)
    jobs, blur = [], footage.Blur() if facts.get("blur") == "yes" else None
    for t in forms:
        a, b = np.array(t["a"]), np.array(t["b"])
        middle, along = (a + b) / 2, (b - a) / np.linalg.norm(b - a)
        look = math.degrees(math.atan2(-along[1], along[0])) % 360
        foot, wide = float(height(middle[:1], middle[1:])[0]), (np.linalg.norm(b - a) + 7) * .4 / f.SCALE
        query = f"x={middle[0] / f.SCALE:.7f}&z={-middle[1] / f.SCALE:.7f}&y={foot + wide * .4:.7f}&w=1800&h=1240&zoom={1 / wide:.1f}&look={look:.1f}&tilt=8"
        jobs += [dict(query=query + mine, tiles=was, out=str(out / f"show-{t['seed']}-0.png")), dict(query=query + mine, tiles=stand, out=str(out / f"show-{t['seed']}-1.png"))]
    serve.shoot(jobs, out)
    rows = []
    for t in forms:
        im = cv2.imread(str(out / f"home-{t['sheet']}-{t['n']}.png"))
        im = blur(im)[0] if blur else im
        k = min(640 / im.shape[1], 440 / im.shape[0])
        im = cv2.resize(im, None, fx=k, fy=k)
        cell = np.full((440, 640, 3), 255, "u1")
        cell[:im.shape[0], :im.shape[1]] = im
        # The page doesn't come closer than this, so the middle is cut out.
        rows.append(np.hstack([cell, *(cv2.imread(str(out / f"show-{t['seed']}-{n}.png"))[340:780, 580:1220] for n in (0, 1))]))
    cv2.imwrite(str(out / "show.jpg"), np.vstack(rows), [cv2.IMWRITE_JPEG_QUALITY, 88])


if __name__ == "__main__":
    if len(sys.argv) < 4:
        sys.exit(__doc__)
    dict(flat=flat, read=read, draw=draw, show=show)[sys.argv[1]](*sys.argv[2:])
