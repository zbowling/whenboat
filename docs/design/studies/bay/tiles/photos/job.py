"""One building's job: started from its place and its photos, drawn by any agent, checked, and submitted.

job.py new QUEUE WORK NAME LONGITUDE LATITUDE     start a job folder, with a plain block to draw over
job.py photo QUEUE NAME FILE key=value ...        add a photo: at=lon,lat look=degrees up=degrees fov=degrees source=words
job.py turn QUEUE NAME DEGREES                    turn the drawing's front, 90, 180 or 270 degrees counterclockwise, with SITE and OUTLINE
job.py look QUEUE WORK NAME                       a quick look, about 15 s: the model beside each photo and the scan, and what is wrong
job.py submit QUEUE WORK NAME by=words            hand it to the tester; tokens=NUMBER says what it took
job.py list QUEUE                                 every job and its state, most important first

README.md beside this file has the format of a job folder. Nothing in the repository changes."""
import ast, builtins, hashlib, importlib, json, math, os, re, shutil, subprocess, sys, time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from types import SimpleNamespace
import numpy as np, shapely as sh
from PIL import Image, ImageDraw, ImageOps
from shapely import affinity

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE.parent), str(HERE.parent / "review"), str(HERE)]
import frame as f

FORMAT = 1
STATES = ("open", "submitted", "returned", "accepted")
EYE = 2.2  # metres from the street to a camera on a car's roof, or a little over a person's eyes
STEP = .1  # metres that the apps' models are rounded to (web/brand/bay/city.mjs)
THIN = .145  # metres between two layers of paint on a wall, at the least
W, H = 700, 525
KIT = {"Model", "Wall", "GLASS", "LAYER", "LETTERS"}  # what a drawing may take from kit.py, and besides that only math
# Python's own names that a drawing may use, and what may stand after a dot: kit.py's shapes, math, and the ways of lists, sets, tables and texts.
# What isn't here is refused, since a name that leads to files can be reached in more ways than a list of bad ones would hold.
NAMES = set("abs all any bool dict divmod enumerate filter float frozenset int iter len list map max min next pow range reversed round set slice sorted str sum tuple zip".split())
DOTS = KIT | {n for n in dir(math) if n[0] != "_"} | set("""append extend insert pop remove sort reverse index count copy get items keys values update add union split strip join lower upper replace startswith endswith
    long at face loft prism box corners ring machine taper dome gable hip rod panel hull blade flat block band tiles cornice pier balcony door windows shop awning bay sign words""".split())


def read(job):
    return json.loads((job / "job.json").read_text())


def write(job, told):
    """In one step, so that another agent never reads half a file."""
    half = job / f"job.json.{os.getpid()}"
    half.write_text(json.dumps(told, indent=1, ensure_ascii=False) + "\n")
    half.replace(job / "job.json")


def note(told, state, by, what):
    told["state"] = state
    told["history"].append(dict(at=time.strftime("%Y-%m-%dT%H:%MZ", time.gmtime()), state=state, by=by, what=what))


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def lint(path):
    """What a drawing does besides drawing. It runs on other people's machines, so it may only compute and call the model."""
    try:
        tree = ast.parse(path.read_text())
    except SyntaxError as e:
        return [f"line {e.lineno}: {e.msg}"]
    out = []
    for n in ast.walk(tree):
        if isinstance(n, (ast.Import, ast.ImportFrom)):
            names, of = {a.name for a in n.names}, "." * n.level + (n.module or "") if isinstance(n, ast.ImportFrom) else None
            if not (names <= {"math"} if of is None else of == "math" and names <= DOTS or of == "landmarks" and names == {"kit"} or of == "landmarks.kit" and names <= KIT):
                out.append(f"line {n.lineno}: imports {', '.join(sorted(names))}, and only math and kit.py are allowed")
        elif isinstance(n, ast.Attribute) and not isinstance(n.ctx, ast.Load):
            out.append(f"line {n.lineno}: changes {n.attr} of something, and a drawing may only read")
        elif isinstance(n, ast.Attribute) and n.attr not in DOTS or isinstance(n, ast.Name) and (n.id.startswith("__") or hasattr(builtins, n.id) and n.id not in NAMES):
            out.append(f"line {n.lineno}: uses {n.attr if isinstance(n, ast.Attribute) else n.id}")
        elif isinstance(n, (ast.ClassDef, ast.Match, ast.With, ast.Try, ast.AsyncFunctionDef)):
            out.append(f"line {n.lineno}: has a {type(n).__name__.lower()}, which a drawing doesn't need")
    top = {t.id for n in tree.body if isinstance(n, ast.Assign) for t in n.targets if isinstance(t, ast.Name)}
    out += [f"{k} is missing" for k in ("PLACE", "TURN", "SITE") if k not in top]
    if not any(isinstance(n, ast.FunctionDef) and n.name == "draw" for n in tree.body):
        out.append("draw(m, plain) is missing")
    return out


def area_of(i, j):
    return next(a for a, spec in f.AREAS.items() if spec["box"][0] <= i < spec["box"][2] and spec["box"][1] <= j < spec["box"][3])


def squares(shape, area=None):
    """The squares a shape in real metres touches, as (area, i, j)."""
    s = f.SIDE * f.SCALE
    a, b, c, d = (int(v // s) for v in shape.bounds)
    return [(area or area_of(i, j), i, j) for i in range(a, c + 1) for j in range(b, d + 1)]


def load(job):
    """The landmark in a job's folder."""
    import landmarks, landmarks.kit  # kit before the folder joins the path, so that nothing there takes its place
    if other := sorted(p.name for p in job.rglob("*.py") if p != job / f"{job.name}.py"):
        sys.exit(f"{job.name} has {', '.join(other)} beside its drawing, which nobody checked")
    # Python would run a compiled copy in place of the drawing that is checked here.
    for p in [*job.rglob("__pycache__")]:
        shutil.rmtree(p)
    if other := sorted(p.name for p in job.rglob("*") if p.suffix in (".pyc", ".so", ".pyd")):
        sys.exit(f"{job.name} has {', '.join(other)} beside its drawing, which nobody can check")
    path, ours = job / f"{job.name}.py", HERE.parent / "landmarks" / f"{job.name}.py"
    # One that the repository has may do more than a new one may.
    if not (ours.exists() and ours.read_bytes() == path.read_bytes()) and (bad := lint(path)):
        sys.exit(f"{job.name}: {'; '.join(bad)}")
    if str(job) not in landmarks.__path__:
        landmarks.__path__.insert(0, str(job))
    # One of the same name may have been loaded from the repository.
    sys.modules.pop(f"landmarks.{job.name}", None)
    importlib.invalidate_caches()
    return landmarks.Landmark(job.name)


def scans(work, wanted):
    (work / "scans").mkdir(parents=True, exist_ok=True)
    todo = [s for s in wanted if not (work / "scans" / "{}-{}-{}.npz".format(*s)).exists()]
    with ThreadPoolExecutor(3) as pool:
        list(pool.map(lambda s: subprocess.run([sys.executable, HERE.parent / "fetch.py", work / "scans", *map(str, s)], check=True), todo))


def new(queue, work, name, lon, lat, *title):
    job = queue / name
    if job.exists():
        sys.exit(f"{job} exists")
    import build, start, landmarks, plan
    x, y = (float(v) for v in f.table(float(lon), float(lat)))
    scans(work, squares(sh.Point(x, y).buffer(60)))
    job.mkdir(parents=True)
    (job / "photos").mkdir()
    landmarks.__path__.insert(0, str(job))
    if name in {p.stem for p in (HERE.parent / "landmarks").glob("*.py")}:
        (job / f"{name}.py").write_text((HERE.parent / "landmarks" / f"{name}.py").read_text())
        world = None
    else:
        world = start.main(work, name, float(lon), float(lat), job)
    mark = load(job)
    if world is None:
        area = squares(mark.site)[0][0]
        world = build.Area(work / "data", area, build.Survey(work / "scans", area))
    near = [r for r in world.roads if r[0].distance(mark.site) < 40]
    around = [q for q, _ in world.homes if q.distance(mark.site) < 60]
    beside = [q for q in around if q.intersection(mark.site).area < .4 * q.area]
    lot = sh.union_all([q for q in around if q.intersection(mark.site).area >= .4 * q.area])
    height = ground(work, squares(mark.site)[0][0])[1]
    p = triangles(mark, height)[0]
    tall = round(float(p[:, 2].max() - height([mark.x], [mark.y])[0]) * f.SCALE / f.TALL, 1)
    told = dict(format=FORMAT, name=name, title=" ".join(title) or name.replace("_", " ").capitalize(), state="open", place=list(mark.code.PLACE), tall=tall, priority=plan.importance(work, squares(mark.site)[0][0], *mark.code.PLACE), photos=[], history=[],
                roads=[dict(line=sh.set_precision(sh.clip_by_rect(r[0], mark.x - 200, mark.y - 200, mark.x + 200, mark.y + 200), .1).wkt, wide=round(r[1], 1), kind=r[2]) for r in near],
                neighbors=[sh.set_precision(as_drawn(q), .1).wkt for q in beside],
                attached=[k for k, q in enumerate(beside) if lot.boundary.intersection(q.buffer(.4)).length > 3])
    note(told, "open", "job.py", "started")
    write(job, told)
    print(job)


def as_drawn(home):
    """A building beside the job's as the map draws it: the generator makes a small one a rectangle."""
    whole = sh.minimum_rotated_rectangle(home)
    return whole if home.area < 400 and home.area > .6 * whole.area else home.simplify(.5)


def photo(queue, name, file, *facts):
    """Copies a photo into the job, no wider than 1600 pixels and without its metadata."""
    job = queue / name
    told = read(job)
    facts = dict(a.split("=", 1) for a in facts)
    im = ImageOps.exif_transpose(Image.open(file)).convert("RGB")
    im.thumbnail((1600, 1600))
    taken = [p["file"] for p in told["photos"]] + [p.name for p in (job / "photos").glob("*")]
    n = f"{max((int(m[0]) for t in taken if (m := re.match(r'[0-9]+', t))), default=0) + 1:02}.jpg"
    im.save(job / "photos" / n, quality=88)
    at = [float(v) for v in facts["at"].split(",")] if "at" in facts else None
    told["photos"].append(dict(file=n, at=at, **{k: float(facts[k]) for k in ("look", "up", "fov", "eye") if k in facts},
                               **{k: facts[k] for k in ("taken", "source", "what") if k in facts}))
    write(job, told)
    print(job / "photos" / n)


def unphoto(job, gone):
    """Takes the photos out of a job whose facts `gone` says yes to, with every picture made from them."""
    told = read(job)
    some = [p for p in told["photos"] if gone(p)]
    if not some:
        return
    for p in some:
        (job / "photos" / p["file"]).unlink(missing_ok=True)
    for made in ("check", "flat"):
        shutil.rmtree(job / made, ignore_errors=True)
    told["photos"] = [p for p in told["photos"] if p not in some]
    write(job, told)
    print(len(some), "photos of skipped parts removed")


def turn(queue, name, by):
    """Turns x and y of the drawing's frame, and leaves the building where it is."""
    path = queue / name / f"{name}.py"
    by = int(by) % 360
    code = path.read_text()
    for n in ast.parse(code).body[::-1]:
        if not isinstance(n, ast.Assign) or getattr(n.targets[0], "id", None) not in ("TURN", "SITE", "OUTLINE", "OWN_GROUND"):
            continue
        old = ast.get_source_segment(code, n)
        value = ast.literal_eval(n.value)
        if n.targets[0].id == "TURN":
            value = round((value + by) % 360, 1)
        else:
            for _ in range(by // 90):  # back by as much as TURN goes forward, so that the walls stay
                value = [(y, -x) for x, y in value]
        code = code.replace(old, f"{n.targets[0].id} = {value}")
    path.write_text(code)


def triangles(mark, height):
    from shapes import Mesh
    m = Mesh()
    mark.draw(m, height, False)
    return np.concatenate(m.p), np.concatenate(m.c)


def machines(path, mark, region, height):
    """Writes what the scan has on the roof, small and higher than what is around it, into the drawing as MACHINES."""
    from scipy import ndimage as nd
    p = triangles(SimpleNamespace(draw=lambda m, h, plain: bare(mark, m, h)), height)[0]
    t = (p * (1, 1, f.SCALE / f.TALL)).reshape(-1, 3, 3)
    n = np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0])
    t = t[n[:, 2] > .95 * np.linalg.norm(n, axis=1)]
    own = mark.place(mark.code.OUTLINE) if hasattr(mark.code, "OUTLINE") else mark.site
    a, b, c, d = own.bounds
    x, y = np.meshgrid(np.arange(a, c, .5), np.arange(b, d, .5))
    flat, found = sh.polygons(t[..., :2]), []
    drawn = np.full(x.size, -99.)
    for i, k in sh.STRtree(flat).query(sh.points(x.ravel(), y.ravel()), "intersects").T:
        drawn[i] = max(drawn[i], t[k, :, 2].mean())
    drawn = drawn.reshape(x.shape)
    solid = region.pick(x.ravel(), y.ravel(), lambda g, x, y: g.sample("solid", x, y, 0)).reshape(x.shape)
    # The roof in the scan is what is level around a thing. Edges, and roofs that the drawing steps, are left alone.
    up = solid - nd.percentile_filter(solid, 35, 17)
    even = nd.maximum_filter(drawn, 5) - nd.minimum_filter(drawn, 5) < .1
    label, _ = nd.label((up > .5) & (up < 3.9) & even & sh.contains_xy(own.buffer(-1.6), x, y))
    foot = float(np.min(height(*np.asarray(sh.segmentize(mark.site.exterior, 5).coords).T))) * f.SCALE / f.TALL
    turn = np.radians(mark.turn)
    for j, (rows, cols) in enumerate(nd.find_objects(label)):
        here = label[rows, cols] == j + 1
        u, v = x[rows, cols][here] - mark.x, y[rows, cols][here] - mark.y
        u, v = u * np.cos(turn) + v * np.sin(turn), v * np.cos(turn) - u * np.sin(turn)
        wide, deep = np.ptp(u) + .5, np.ptp(v) + .5
        if here.sum() < 6 or max(wide, deep) > 8 or here.sum() * .25 < .31 * wide * deep:
            continue
        # Its lid must not reach a wall or a step of the drawing.
        du, dv = ((x - mark.x) * np.cos(turn) + (y - mark.y) * np.sin(turn), (y - mark.y) * np.cos(turn) - (x - mark.x) * np.sin(turn))
        under = drawn[(abs(du - (u.max() + u.min()) / 2) < wide / 2 + .4) & (abs(dv - (v.max() + v.min()) / 2) < deep / 2 + .4)]
        if np.ptp(under) > .1:
            continue
        low = float(np.median(under)) - foot
        high = low + min(2., float(np.percentile(up[rows, cols][here], 70)))
        found.append(tuple(round(float(q), 1) for q in ((u.max() + u.min()) / 2, (v.max() + v.min()) / 2, max(.7, wide - .5), max(.7, deep - .5), low, high)))
    code = path.read_text()
    for node in ast.parse(code).body:
        if isinstance(node, ast.Assign) and getattr(node.targets[0], "id", None) == "MACHINES":
            code = code.replace(ast.get_source_segment(code, node) + "\n", "")
    if found:
        after = next(n for n in ast.parse(code).body if isinstance(n, ast.Assign) and getattr(n.targets[0], "id", None) == "SITE")
        line = ast.get_source_segment(code, after)
        rest = code[code.index(line) + len(line):].split("\n", 1)
        code = code[:code.index(line) + len(line)] + rest[0] + f"\nMACHINES = {found}\n" + rest[1]
    path.write_text(code)
    mark.code.MACHINES = found
    return found


def bare(mark, mesh, height):
    """The drawing without the machines that were written into it."""
    kept, mark.code.MACHINES = getattr(mark.code, "MACHINES", ()), ()
    mark.draw(mesh, height, False)
    mark.code.MACHINES = kept


def model(mark, height, path):
    """The landmark alone, as the apps draw it: in the table's metres around its place, every corner rounded to STEP."""
    from shapes import glb
    p, colors = triangles(mark, height)
    p = np.round(p * (1, 1, f.SCALE) / STEP) * STEP / (1, 1, f.SCALE)
    foot = float(np.min(height(*np.asarray(sh.segmentize(mark.site.exterior, 5).coords).T)))
    p = np.stack([(p[:, 0] - mark.x) / f.SCALE, p[:, 2] - foot, -(p[:, 1] - mark.y) / f.SCALE], -1)
    t = p.reshape(-1, 3, 3)
    n = np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0])
    n = (n / np.maximum(np.linalg.norm(n, axis=1), 1e-20)[:, None]).repeat(3, 0)
    glb(path, [(p.astype("f4"), n.astype("f4"), colors.astype("f4"), np.arange(len(p), dtype="u4"))], [{"mesh": 0, "name": "model"}])


def ground(work, area):
    import build
    region = build.Region(work / "scans", area, ("ground", "deck", "solid", "photo"))

    def height(x, y):
        x, y = np.asarray(x, "f8"), np.asarray(y, "f8")
        return f.stand(x, y, region.ground(x, y), region.base(x, y))
    return region, height


def hexed(c):
    """A mesh's color as a drawing writes it."""
    return "".join(f"{round(255 * (12.92 * v if v < .0031308 else 1.055 * v ** (1 / 2.4) - .055)):02x}" for v in map(float, c[:3]))


def crowded(p, colors):
    """The painted shapes that lie so close over another that rounding pushes them through each other: where, both colors, and the metres between."""
    t = (p * (1, 1, f.SCALE)).reshape(-1, 3, 3)
    n = np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0])
    size = np.linalg.norm(n, axis=1)
    keep = (size > .1) & (np.abs(n[:, 2]) < .1 * size)
    t, n, paint = t[keep], n[keep] / size[keep, None], colors.reshape(-1, 3, colors.shape[-1])[keep, 0]
    around = np.round(np.degrees(np.arctan2(n[:, 1], n[:, 0])) / 2).astype(int) % 180
    odd = {}
    for a in np.unique(around):
        some = np.flatnonzero(around == a)
        out = n[some[0]]
        along = np.array([-out[1], out[0], 0])
        deep = t[some].mean(1) @ out
        flat = sh.polygons(np.stack([t[some] @ along, t[some][..., 2]], -1))
        one, two = sh.STRtree(flat).query(flat, predicate="intersects")
        gap = deep[two] - deep[one]
        near = (gap > -.005) & (gap < THIN) & (paint[some][one] != paint[some][two]).any(1)
        one, two = one[near], two[near]
        over = sh.area(sh.intersection(flat[one], flat[two])) > .05
        for i, j, apart in zip(some[one[over]].tolist(), some[two[over]].tolist(), gap[near][over].tolist()):
            odd.setdefault(j, (t[j].mean(0), *(hexed(paint[k]) for k in (j, i)), round(apart, 2)))
    return list(odd.values())


def toward(mark, shape):
    """Where a shape's middle is, in the drawing's x and y."""
    turn, a, b = np.radians(mark.turn), shape.centroid.x - mark.x, shape.centroid.y - mark.y
    return round(float(a * np.cos(turn) + b * np.sin(turn)), 1), round(float(b * np.cos(turn) - a * np.sin(turn)), 1)


def roof(region, mark):
    """The roof's color in the aerial photo, as the generator paints the roofs around it."""
    import buildings
    inside = (mark.place(mark.code.OUTLINE) if hasattr(mark.code, "OUTLINE") else mark.site).buffer(-1.5)
    if inside.is_empty:
        return None
    a, b, c, d = inside.bounds
    x, y = (v.ravel() for v in np.meshgrid(np.arange(a, c, .5), np.arange(b, d, .5)))
    keep = sh.contains_xy(inside, x, y)
    c = buildings.roof(np.stack([region.pick(x[keep], y[keep], lambda g, x, y, k=k: g.color(x, y)[:, k]) for k in range(3)], 1))
    return c if isinstance(c, str) else "".join(f"{round(255 * v):02x}" for v in c)


def steps(mark, told):
    """How far each attached neighbor's front stands before (-) or behind (+) the drawing's own, where they meet. The map can be wrong too, so it is a remark."""
    ring = np.array(getattr(mark.code, "OUTLINE", ()), float)
    if len(ring) < 3:
        return []
    if slant := getattr(mark.code, "SLANT", None):
        ring[:, 1] += slant[0] * ring[:, 0] * np.clip((slant[2] - ring[:, 1]) / (slant[2] - slant[1]), 0, 1)
    own, out = sh.Polygon(ring), []
    x0, _, x1, _ = own.bounds
    for q in (sh.from_wkt(told["neighbors"][k]) for k in told.get("attached", [])):
        q = affinity.rotate(affinity.translate(q, -mark.x, -mark.y), -mark.turn, origin=(0, 0))
        side = 1 if q.centroid.x > x1 else -1 if q.centroid.x < x0 else 0
        x = x1 if side > 0 else x0
        here, there = (g.intersection(sh.box(x - 1, -999, x, 999) if (g is own) == (side > 0) else sh.box(x, -999, x + 1, 999)) for g in (own, q))
        if side and not here.is_empty and not there.is_empty and .7 < abs(step := there.bounds[1] - here.bounds[1]) < 6:
            out.append(dict(side="right" if side > 0 else "left", metres=round(step, 1)))
    return out


def measured(work, job, told):
    import check
    mark = load(job)
    region, height = ground(work, squares(mark.site)[0][0])
    roads = [(sh.from_wkt(r["line"]), r["wide"], r["kind"]) for r in told["roads"]]
    score = check.measure(SimpleNamespace(roads=roads), region, mark, height)
    p, colors = triangles(mark, height)
    if close := crowded(p, colors):
        turn = np.radians(mark.turn)
        d = np.array([c[0] for c in close]) - (mark.x, mark.y, float(height([mark.x], [mark.y])[0]) * f.SCALE)
        spots = sorted({(round(float(a * np.cos(turn) + b * np.sin(turn)), 1), round(float(b * np.cos(turn) - a * np.sin(turn)), 1), round(float(c / f.TALL), 1), *who)
                        for (a, b, c), (_, *who) in zip(d, close)})
        score["wrong"].append(f"layers on a wall are less than 15 cm apart, and the apps' rounding pushes them through each other")
        # One line for each pair of colors, or a long band would hide the rest.
        score["thin_layers"] = len(close)
        score["thin_at"] = [dict(at=s[:3], over=s[3], under=s[4], metres=s[5]) for s in {s[3:5]: s for s in spots}.values()][:12]
    flat = sh.polygons(p.reshape(-1, 3, 3)[..., :2])
    foot = sh.union_all(flat[sh.area(flat) > .01]).buffer(.01)
    into = [(round(q.intersection(foot).area, 1), q) for q in map(sh.from_wkt, told.get("neighbors", []))]
    if max((a for a, _ in into), default=0) > 2:
        score["wrong"].append("it runs into the building beside it")
        score["runs_into"] = [dict(square_metres=a, toward=toward(mark, q)) for a, q in into if a > 2]
    # A narrow strip between it and a neighbor that it should touch.
    for q in (sh.from_wkt(told["neighbors"][k]) for k in told.get("attached", [])):
        both = foot.union(q)
        strip = both.buffer(.6, join_style="mitre").buffer(-.6, join_style="mitre").difference(both)
        strips = [g for g in sh.get_parts(strip) if g.area > 1.5 and g.distance(q) < .1 and g.distance(foot) < .1]
        if strips:
            score.setdefault("gaps", []).extend(dict(square_metres=round(g.area, 1), at=toward(mark, g)) for g in strips)
    score["roof"] = roof(region, mark)
    if found := steps(mark, told):
        score["steps"] = found
    if "gaps" in score:
        score["wrong"].append("a narrow gap is left between it and the building it is attached to")
    return mark, region, height, score


def look(queue, work, name, out=None):
    import check, serve
    job = queue / name
    told = read(job)
    bad = lint(job / f"{name}.py")
    if bad:
        sys.exit("\n".join(bad))
    out = (out or job / "check").resolve()
    out.mkdir(exist_ok=True)
    mark = load(job)
    machines(job / f"{name}.py", mark, *ground(work, squares(mark.site)[0][0]))
    mark, region, height, score = measured(work, job, told)
    model(mark, height, out / "model.glb")
    check.surface(region, mark, out / "scan.glb")
    x0, y0, x1, y1 = mark.site.bounds
    tall = max(score["height"], min(score["scan_height"], 3 * score["height"]))
    wide = max(math.hypot(x1 - x0, y1 - y0) * .62, tall * .95) / f.SCALE
    up = min(tall * f.TALL / f.SCALE * .4, wide)
    at = f"x={((x0 + x1) / 2 - mark.x) / f.SCALE:.6f}&z={-((y0 + y1) / 2 - mark.y) / f.SCALE:.6f}&w={W}&h={H}&zoom={1 / wide:.1f}"
    jobs, rows = [], []
    base = float(np.min(height(*np.asarray(sh.segmentize(mark.site.exterior, 5).coords).T)))
    for k, p in enumerate(told["photos"]):
        if not p.get("at"):
            rows.append((p, None))
            continue
        x, y = (float(v) for v in f.table(*p["at"]))
        w, h = Image.open(job / "photos" / p["file"]).size
        tall_ = round(W * h / w)
        # The model's own zero is the lowest ground of its site, and the camera stood on the street.
        up_ = (float(height(np.array([x]), np.array([y]))[0]) - base) * f.SCALE / f.TALL
        jobs.append(dict(query=f"glb=/@fs{out}/model.glb&eye={x - mark.x:.2f},{p.get('eye', EYE) + up_:.2f},{mark.y - y:.2f}&look={p.get('look', 0)}&up={p.get('up', 0)}&fov={p.get('fov', 70)}&w={W}&h={tall_}",
                         out=str(out / f"photo-{k}.png")))
        rows.append((p, out / f"photo-{k}.png"))
    sides = (*((k * 90 - mark.turn + 0) % 360 for k in range(4)),)
    for k, s in enumerate(sides):
        jobs += [dict(query=f"{at}&glb=/@fs{out}/{n}.glb&y={up:.6f}&look={s:.1f}&tilt=28", out=str(out / f"{n}-{k}.png")) for n in ("model", "scan")]
    jobs += [dict(query=f"{at}&glb=/@fs{out}/{n}.glb&look=0&tilt=90", out=str(out / f"{n}-4.png")) for n in ("model", "scan")]
    serve.shoot(jobs, out)
    # One picture of the photos, one of the scan.
    pairs = []
    for p, shot in rows:
        photo_ = Image.open(job / "photos" / p["file"]).convert("RGB")
        photo_ = photo_.resize((W, round(W * photo_.height / photo_.width)))
        sheet = Image.new("RGB", (2 * W + 6, photo_.height), "white")
        sheet.paste(photo_, (0, 0))
        if shot:
            sheet.paste(Image.open(shot).convert("RGB"), (W + 6, 0))
        say(sheet, 0, p["file"])
        say(sheet, W + 6, "the model from the same place" if shot else "no place given for this photo")
        pairs.append(sheet)
    if pairs:
        sheet = Image.new("RGB", (2 * W + 6, sum(p.height + 6 for p in pairs)), "white")
        y = 0
        for p in pairs:
            sheet.paste(p, (0, y))
            y += p.height + 6
        sheet.save(out / "photos.jpg", quality=88)
    sheet = Image.new("RGB", (5 * W, 2 * H), "white")
    for r, n in enumerate(("model", "scan")):
        for k in range(5):
            sheet.paste(Image.open(out / f"{n}-{k}.png").convert("RGB"), (k * W, r * H))
            say(sheet, k * W, f"{n}, " + ("from above, north up" if k == 4 else ("the front", "the left end", "the back", "the right end")[k]), r * H)
    sheet.save(out / "sheet.jpg", quality=88)
    for p in jobs:
        Path(p["out"]).unlink(missing_ok=True)
    score["drawing"] = sha(job / f"{name}.py")
    (out / "score.json").write_text(json.dumps(score, indent=1) + "\n")
    print(json.dumps(score, indent=1))
    return score


def say(sheet, x, words, y=0):
    ImageDraw.Draw(sheet).text((x + 10, y + 8), words, fill="black", font_size=22, stroke_width=3, stroke_fill="white")


def spot(mark, height, title):
    """The landmark's line for spots.json: about half its triangles, and its height give or take a tenth."""
    from shapes import Mesh
    m = Mesh()
    mark.draw(m, height, False)
    t = np.concatenate(m.p).reshape(-1, 3, 3)
    c = mark.site.centroid
    across = max(10, round(sh.minimum_bounding_radius(mark.site)))
    top = float(t[..., 2].max()) * f.SCALE
    lon, lat = f.degrees(c.x, c.y)
    return dict(name=title, landmark=mark.name, at=[round(float(lon), 5), round(float(lat), 5)], across=across, by="tiles",
                count=int(len(t) // 20 * 10), top=[math.floor(top * .9), math.ceil(top * 1.1)])


def submit(queue, work, name, *facts):
    job = queue / name
    told = read(job)
    facts = dict(a.split("=", 1) for a in facts)
    by = facts.get("by")
    if not by:
        sys.exit("say who made it: by=the model's name")
    if told["state"] not in ("open", "returned"):
        sys.exit(f"{name} is {told['state']}: a tester has to send it back first")
    bad = lint(job / f"{name}.py")
    if bad:
        sys.exit("\n".join(bad))
    if not told["photos"]:
        sys.exit("a job needs at least one photo")
    mark, _, height, score = measured(work, job, told)
    if not hasattr(mark.code, "OUTLINE"):
        sys.exit("state OUTLINE, the building's walls without awnings: otherwise the margin of SITE counts as walls")
    seen = job / "check" / "score.json"
    if not seen.exists() or json.loads(seen.read_text()).get("drawing") != sha(job / f"{name}.py"):
        sys.exit("the drawing changed since the last look: run look, and look at the pictures")
    open_ = [w for w in score["wrong"] if w not in told.get("excused", {})]
    if open_:
        sys.exit("still wrong: " + "; ".join(open_) + "\nFix it, or say why it is right in `excused` of job.json: {\"the words above\": \"why\"}")
    told["spot"] = spot(mark, height, told["title"])
    told["score"] = {k: score[k] for k in ("triangles", "far_triangles", "height", "scan_height", "footprint_match", "height_error")}
    told["drawing"] = sha(job / f"{name}.py")
    told.setdefault("spent", []).append(dict(at=time.time(), by=by, tokens=int(facts["tokens"]) if "tokens" in facts else None))
    import plan
    # Whoever hands out jobs sees the old state with the claim, or the new one without.
    with plan.alone(queue):
        now, claim = read(job), job / "claim"
        if now["state"] != told["state"] or now["history"] != told["history"]:
            sys.exit(f"{name} is {now['state']} now: somebody else worked on it")
        if claim.exists() and claim.read_text() not in (by, ""):
            sys.exit(f"{name} was taken by {claim.read_text()} since")
        note(told, "submitted", by, "submitted")
        write(job, told)
        (job / "claim").unlink(missing_ok=True)
    print(name, "submitted")


def listed(queue):
    import plan
    for name, told in sorted(plan.jobs(queue).items(), key=lambda j: -plan.rank_of(j[1])):
        last, who = told["history"][-1], plan.claimed(queue / name)
        print(f"{plan.rank_of(told):5g} {told['state']:10} {name:32} {len(told['photos'])} photos  " + (f"taken by {who}" if who else f"{last['by']}: {last['what']}"))


if __name__ == "__main__":
    if len(sys.argv) < 3:
        sys.exit(__doc__)
    what, queue, *rest = sys.argv[1:]
    queue = Path(queue).resolve()
    if what in ("new", "look", "submit"):
        rest[0] = Path(rest[0]).resolve()
    dict(new=new, photo=photo, turn=turn, look=look, submit=submit, list=listed)[what](queue, *rest)
