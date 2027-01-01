"""Ordinary homes from a drive, with one short look each: code flattens their fronts onto one sheet, a model fills in a line a home, and code draws it.

homes.py flat WORK AREA I,J OUT VIDEO [from=S] [to=S] [mount=D] [lean=D] [most=N] [keep=yes]   sheets of fronts along a part of a drive, in seconds: OUT/sheet-N.jpg and OUT/homes.json.
                                                                        keep=yes saves the cut views, to put sheets together again without the video
homes.py flat WORK AREA I,J OUT PHOTOS [most=N]                          the same from street.py's folder of public photos
homes.py read OUT MODEL [at=N] [url=BASE] [key=NAME]                     asks a model for each sheet, N at once, and writes OUT/read-MODEL.json, OUT/cost-MODEL.json and OUT/forms.json.
                                                                        Without url it runs the `claude` command. With it, any server that speaks OpenAI's chat format,
                                                                        also a local one, with the key from the environment variable NAME
homes.py ask OUT                                                        OUT/ask.txt, for an agent that reads the sheets itself and writes OUT/answers/sheet-N.txt
homes.py take OUT MODEL                                                 the same files as `read`, out of OUT/answers
homes.py compare OUT [MODEL]                                            what each model read and used, and how often it agrees with MODEL
homes.py place OUT MODEL                                                OUT/forms.json again from what MODEL read, without asking: each form at the home it really shows
homes.py draw WORK AREA I,J OUT TILES                                   builds the square with those fronts in a scratch folder, TILES, and without them in TILES-before
homes.py show WORK AREA I,J OUT TILES [most=N | only=S-N,S-N] [blur=yes]   OUT/show.jpg: the photo, the map before and the map after, side by side,
                                                                        for some homes or for the ones named by sheet and number.
                                                                        Blur people and vehicles in any picture that leaves the project

README.md beside this file has the form. Homes within 400 m of a drive's first and last point, and of the parts that VIDEO's .skip.json hides, are left out: a drive often starts at somebody's home."""
import base64, json, math, os, pickle, re, subprocess, sys, tempfile, time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import cv2, numpy as np, shapely as sh

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE.parent), str(HERE), str(HERE.parent / "review")]
import buildings, frame as f, front, job

front.PX, front.OVER = 32, 2.5  # a home needs fewer pixels than a shop, and more around it: a camera's place is off by metres
AWAY = 400  # metres from a drive's ends, and from the parts that its .skip.json hides
REACH = 32  # metres from the camera to a front, at most
CELL = 520, 690  # pixels for a home on a sheet: its front, and two side views under it
ACROSS, DOWN = 3, 2
STEP = 6  # metres that the car went between two views of a home
BESIDE = 5  # metres to each side of a wall that the side views show
ROUND = 7680, 3840  # pixels of a whole turn, and from straight up to straight down
ASK = """You read flattened street photos of home fronts for a 3D map. The sheet has up to 6 cells, each a numbered home in three pictures. The large one is its front seen straight on, put together from three moments of a drive, with a ruler in metres: x along the bottom from the home's expected left end, z up the left side from the ground. The ruler belongs to the large picture only.
The two small ones under it are the same front, flattened the same way, from a few metres before and after, with the neighbors. What moves against the wall between them stands in front of it: a porch, a bay, steps, a tree or a car. Use them to tell those from the wall and to see what a car or tree hides in the large one.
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
        ok = (drive["t"] >= float(facts.get("from", 0))) & (drive["t"] <= float(facts.get("to", 1e9)))
        path, when = np.column_stack([drive["x"], drive["y"]])[ok], drive["t"][ok]
    todo = []
    for b in found:
        if drive and np.linalg.norm(drive["private"] - b["middle"], axis=1).min() < AWAY:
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

    began, at_once = time.time(), int(facts.get("at", 4))
    if facts.get("keep") == "yes" and (out / "views.pkl").exists():
        todo, views = pickle.loads((out / "views.pkl").read_bytes())
    else:
        views = driven(todo, drive, source, facts, spot, at_once) if drive else [pictured(t, photos, names, path, source, spot) for t in todo]
    if facts.get("keep") == "yes":
        (out / "views.pkl").write_bytes(pickle.dumps((todo, views)))
    hide = None
    if os.environ.get("BAY_YOLOX"):
        import footage
        hide = footage.Blur().boxes
    made = [some and (fuse(some, hide), some[1:]) for some in views]
    todo, made = zip(*[(t, im) for t, im in zip(todo, made) if im]) if any(made) else ((), ())
    for n, (t, (im, aside)) in enumerate(zip(todo, made)):
        t["sheet"], t["n"] = n // (ACROSS * DOWN) + 1, n % (ACROSS * DOWN) + 1
        cv2.imwrite(str(out / f"home-{t['sheet']}-{t['n']}.png"), im)
    for s in range(1, len(todo) // (ACROSS * DOWN) + 2):
        mine = [(t, im) for t, im in zip(todo, made) if t["sheet"] == s]
        if mine:
            page, used = np.full((CELL[1] * math.ceil(len(mine) / ACROSS), CELL[0] * ACROSS, 3), 255, "u1"), [0] * DOWN
            for t, im in mine:
                row, col = divmod(t["n"] - 1, ACROSS)
                used[row] = max(used[row], put(page[row * CELL[1]:(row + 1) * CELL[1] - 6, col * CELL[0]:(col + 1) * CELL[0] - 6], *im, t))
            page = np.vstack([page[n * CELL[1]:n * CELL[1] + h + 6] for n, h in enumerate(used) if h])  # white costs as much to look at as a home
            cv2.imwrite(str(out / f"sheet-{s}.jpg"), page, [cv2.IMWRITE_JPEG_QUALITY, 88])
    (out / "homes.json").write_text(json.dumps(todo) + "\n")
    print(len(todo), "homes on", math.ceil(len(todo) / ACROSS / DOWN), "sheets,", round(time.time() - began), "s of cutting")


def size_of(t, over):
    return round((math.dist(t["a"], t["b"]) + 2 * over) * front.PX), round((t["tall"] + front.OVER + 1.5) * front.PX)


def driven(todo, drive, source, facts, spot, at_once):
    """For each home its wall from opposite, from before and from after. Each frame is decoded once, however many homes are in it."""
    import footage
    mount, lean = float(facts.get("mount", 0)), float(facts.get("lean", drive["lean"]))
    gone = np.append(0, np.cumsum(np.hypot(np.diff(drive["x"]), np.diff(drive["y"]))))
    turned = np.unwrap(np.radians(drive["heading"]))
    first = int(np.searchsorted(drive["t"], float(facts.get("from", 0))))
    wanted = {}
    for n, t in enumerate(todo):
        here, a, b = gone[first + t["k"]], np.array(t["a"]), np.array(t["b"])
        away = math.hypot(drive["x"][first + t["k"]] - (a + b)[0] / 2, drive["y"][first + t["k"]] - (a + b)[1] / 2)
        step = min(STEP, max(4, away - math.dist(a, b) / 2))  # so that the far end is seen at less than 45 degrees
        for v, far in enumerate((0, -step, step)):
            when = round(4 * float(np.interp(here + far, gone, drive["t"]))) / 4  # a quarter of a second apart, so that homes share frames
            wanted.setdefault(when, []).append((n, v))
    out = [[None] * 3 for _ in todo]

    def frame(job):
        when, some = job
        at = np.array([np.interp(when, drive["t"], drive[k]) for k in "xy"])
        ahead, eye = math.degrees(np.interp(when, drive["t"], turned)), spot(*at) + 2.2
        with tempfile.TemporaryDirectory() as tmp:
            whole, kind = footage.frames(source, drive["told"], round(when, 3), Path(tmp))
            raw = footage.run("-i", whole, "-vf", f"v360={kind}:e:roll={-lean:.2f}:w={ROUND[0]}:h={ROUND[1]}:interp=lanczos", "-frames:v", 1, "-f", "rawvideo", "-pix_fmt", "bgr24", "-")
        turn = np.frombuffer(raw, "u1").reshape(ROUND[1], ROUND[0], 3)
        for n, v in some:
            t, over = todo[n], front.OVER + BESIDE * bool(v)
            (w, h), a, b = size_of(t, over), np.array(t["a"]), np.array(t["b"])
            along = (b - a) / np.linalg.norm(b - a)
            spots = a - at + along * (np.arange(w)[:, None] / front.PX - over)
            up = t["foot"] + t["tall"] + front.OVER - np.arange(h)[:, None] / front.PX - eye
            # A place on the wall is this far around and up from where the lens looks.
            yaw = (np.degrees(np.arctan2(*spots.T)) - ahead - mount + 180) % 360 - 180
            pitch = np.degrees(np.arctan2(up, np.linalg.norm(spots, axis=1)))
            x, y = np.broadcast_to((yaw / 360 + .5) * ROUND[0], (h, w)), (.5 - pitch / 180) * ROUND[1]
            out[n][v] = cv2.remap(turn, x.astype("f4"), y.astype("f4"), cv2.INTER_LINEAR, borderMode=cv2.BORDER_WRAP)
    with ThreadPoolExecutor(at_once) as pool:
        list(pool.map(frame, sorted(wanted.items())))
    return out


def pictured(t, photos, names, path, source, spot):
    """The same from public photos: the best three of a wall, or None."""
    import street
    a, b, views = np.array(t["a"]) + front.SHIFT, np.array(t["b"]) + front.SHIFT, []
    for k in np.argsort(np.linalg.norm(path - (np.array(t["a"]) + t["b"]) / 2, axis=1))[:14]:
        p = photos[names[k]]
        told = dict(at=p["at"], look=p["way"], up=0, fov=p.get("fov", street.FOV), eye=1.6)
        good = front.onto(told, (1600, 1200), a, b, t["tall"], t["foot"], spot)[1]
        if good >= .01:
            views.append((good, told, names[k], p))
    out, plain = [], front.OVER
    for _, told, name, p in sorted(views, key=lambda v: -v[0])[:3]:
        im = cv2.imread(str(street.fetch(source, name, p)))
        try:
            front.OVER = plain + BESIDE * bool(out)
            m, _ = front.onto(told, im.shape[1::-1], a, b, t["tall"] - front.OVER + plain, t["foot"], spot)
        finally:
            front.OVER = plain
        if m is not None:
            out.append(cv2.warpPerspective(im, m, size_of(t, plain + BESIDE * bool(out)), flags=cv2.INTER_AREA | cv2.WARP_INVERSE_MAP))
    return out or None


def closer(one, two):
    """A side view lined up with the one from opposite, or None when it doesn't fit: the wall is a little nearer or farther than the map says."""
    two = front.register(one, two)
    gray = [cv2.GaussianBlur(cv2.cvtColor(i, cv2.COLOR_BGR2GRAY), (0, 0), 2) for i in (one, two)]
    try:
        fit, m = cv2.findTransformECC(*gray, np.eye(2, 3, dtype="f4"), cv2.MOTION_AFFINE, (cv2.TERM_CRITERIA_EPS | cv2.TERM_CRITERIA_COUNT, 60, 1e-4), (two.max(2) > 0).astype("u1"), 5)
    except cv2.error:
        return None
    if fit < .6 or abs(m[:, :2] - np.eye(2)).max() > .12:
        return None
    return cv2.warpAffine(two, m, two.shape[1::-1], flags=cv2.INTER_LINEAR | cv2.WARP_INVERSE_MAP)


def fuse(views, hide):
    """One front from several: each pixel from the view that agrees best with the others, never from a car or a person if another view has the wall."""
    main, edge = views[0], round(BESIDE * front.PX)
    some = [main] + [v for v in (closer(main, v[:, edge:edge + main.shape[1]].copy()) for v in views[1:]) if v is not None]
    if len(some) < 3:
        return main  # two can't tell which of them is right
    seen = np.stack([v.max(2) > 0 for v in some])
    clear = seen.copy()
    for n, v in enumerate(some):
        for a, b, c, d in hide(v) if hide else ():
            e = .06 * max(c - a, d - b)
            clear[n, max(0, int(b - e)):int(d + e), max(0, int(a - e)):int(c + e)] = False
    both = seen.all(0)
    even = [v.astype("f4") * (np.median(main[both], 0) + 1) / (np.median(v[both], 0) + 1) if both.any() else v.astype("f4") for v in some]
    # Compared a little blurred, so that a pixel isn't taken from here and its neighbor from there.
    soft = [cv2.GaussianBlur(v, (0, 0), 3) for v in even]
    apart = {(i, j): np.abs(soft[i] - soft[j]).sum(2) for i, j in ((0, 1), (0, 2), (1, 2))}
    worst = 1e6
    cost = []
    for i in range(3):
        others = [np.where(clear[j], apart[min(i, j), max(i, j)], 0) for j in range(3) if j != i]
        cost.append(sum(others) + worst * ~clear[i] + worst * 10 * ~seen[i])
    cost = np.stack(cost)
    cost[0] -= 30  # the view from opposite is kept unless the two others agree that it is wrong: a seam costs more than a pole
    pick = np.where(clear.any(0), cost.argmin(0), 0)
    return np.clip(np.take_along_axis(np.stack(even), pick[None, :, :, None], 0)[0], 0, 255).astype("u1")


class TreeOf:
    """The other buildings than one."""
    def __init__(self, tree, mine):
        self.tree, self.mine = tree, mine

    def blocks(self, line):
        return any(self.tree.geometries[j].intersects(line) and not self.mine.contains(self.tree.geometries[j].centroid) for j in self.tree.query(line))


def put(cell, im, aside, t):
    """A front in its cell, with its number and a ruler that stays readable, and the side views under it."""
    half = cell.shape[1] // 2 - 2
    small = [cv2.resize(v, None, fx=k, fy=k, interpolation=cv2.INTER_AREA) for v in aside for k in [min(half / v.shape[1], 230 / v.shape[0])]]
    under = max((v.shape[0] for v in small), default=0) + 4
    k = min(cell.shape[1] / im.shape[1], (cell.shape[0] - under) / im.shape[0])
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
    for n, v in enumerate(small):
        cell[h + 4:h + 4 + v.shape[0], n * (half + 4):n * (half + 4) + v.shape[1]] = v
    return h + under


KEYS = "input_tokens", "cache_creation_input_tokens", "cache_read_input_tokens", "output_tokens"


def ask(path, model):
    """One question with one picture to the `claude` command, without tools: returns the answer and what was used."""
    told = dict(type="user", message=dict(role="user", content=[
        dict(type="image", source=dict(type="base64", media_type="image/jpeg", data=base64.b64encode(path.read_bytes()).decode())), dict(type="text", text="Read this sheet.")]))
    with tempfile.TemporaryDirectory() as empty:
        done = subprocess.run(["claude", "-p", "--model", model, "--system-prompt", ASK, "--tools", "", "--strict-mcp-config", "--setting-sources", "", "--no-session-persistence",
                               "--input-format", "stream-json", "--output-format", "stream-json", "--verbose"],
                              input=json.dumps(told) + "\n", capture_output=True, text=True, cwd=empty)
    last = [json.loads(line) for line in done.stdout.splitlines() if line.startswith("{")]
    last = next((r for r in reversed(last) if r.get("type") == "result"), None)
    if not last or last.get("is_error"):
        sys.exit(f"{path.name}: {(last or {}).get('result') or done.stderr[-500:] or done.stdout[-500:]}")
    return last["result"], dict({k: last["usage"].get(k) or 0 for k in KEYS}, dollars=last.get("total_cost_usd"))


def ask_server(path, model, url, key):
    """The same question in OpenAI's chat format."""
    import requests
    picture = "data:image/jpeg;base64," + base64.b64encode(path.read_bytes()).decode()
    r = requests.post(url.rstrip("/") + "/chat/completions", headers={"Authorization": f"Bearer {os.environ[key]}"} if key else {}, timeout=600, json=dict(model=model, messages=[
        dict(role="system", content=ASK), dict(role="user", content=[dict(type="image_url", image_url=dict(url=picture)), dict(type="text", text="Read this sheet.")])]))
    if not r.ok:
        sys.exit(f"{path.name}: {r.status_code} {r.text[:500]}")
    told = r.json()
    used = told.get("usage") or {}
    return told["choices"][0]["message"]["content"] or "", dict(input_tokens=used.get("prompt_tokens") or 0, output_tokens=used.get("completion_tokens") or 0, dollars=None)


def lines_of(answer):
    """The lines of JSON in an answer, whatever stands around them."""
    for line in answer.splitlines():
        line = line.strip().rstrip(",")
        if line.startswith("{"):
            try:
                yield json.loads(line)
            except ValueError:
                pass


def usable(t):
    """Whether a line has numbers and colors where the drawing needs them. Parts that don't are taken out of it."""
    number = lambda v: isinstance(v, (int, float)) and not isinstance(v, bool)
    paint = lambda v: isinstance(v, str) and re.fullmatch(r"#?[0-9a-fA-F]{6}", v)
    try:
        ok = all(map(number, (*t["ends"], t["foot"], t["top"]))) and len(t["ends"]) == 2 and t["ends"][1] - t["ends"][0] > 2 and t["top"] - t["foot"] > 1.5
    except (KeyError, TypeError):
        return False
    t["parts"] = [p for p in t.get("parts") or [] if isinstance(p, list) and len(p) in (5, 6) and all(map(number, p[1:5])) and (len(p) == 5 or paint(p[5]))]
    for k in ("wall", "trim"):
        if not paint(t.get(k)):
            t.pop(k, None)
    return ok


def file_of(out, kind, model):
    return Path(out) / f"{kind}-{re.sub(r'[^A-Za-z0-9.]+', '-', model)}.json"


def keep(out, model, answers, seconds=None):
    """Sorts the answers, (sheet, text, what was used), to the homes and writes them down."""
    homes = {(t["sheet"], t["n"]): t for t in json.loads((out / "homes.json").read_text())}
    forms = {}
    for s, text, _ in answers:
        for told in lines_of(text):
            if (t := homes.get((s, told.get("n")))) and usable(told):
                forms[s, told["n"]] = dict(told, seed=t["seed"], a=t["a"], b=t["b"], tall=t["tall"], sheet=s)
    file_of(out, "read", model).write_text("[\n" + ",\n".join(json.dumps(t) for t in forms.values()) + "\n]\n")
    used = {k: sum(u.get(k) or 0 for _, _, u in answers) for k in KEYS}
    spent = [u.get("dollars") for _, _, u in answers]
    total = dict(model=model, sheets=len(answers), homes=len(homes), read=len(forms), **used, tokens=sum(used.values()) or None, dollars=None if None in spent else round(sum(spent), 4), seconds=seconds)
    file_of(out, "cost", model).write_text(json.dumps(total) + "\n")
    print(json.dumps(total))
    place(out, model)


def read(out, model, *rest):
    out, facts = Path(out).resolve(), dict(a.split("=", 1) for a in rest)
    pages = sorted({t["sheet"] for t in json.loads((out / "homes.json").read_text())})
    began = time.time()
    one = (lambda p: ask_server(p, model, facts["url"], facts.get("key"))) if "url" in facts else lambda p: ask(p, model)
    with ThreadPoolExecutor(int(facts.get("at", 8))) as pool:
        made = list(pool.map(lambda s: one(out / f"sheet-{s}.jpg"), pages))
    keep(out, model, [(s, *m) for s, m in zip(pages, made)], round(time.time() - began, 1))


def asked(out):
    out = Path(out).resolve()
    (out / "answers").mkdir(exist_ok=True)
    (out / "ask.txt").write_text(ASK + "\n")
    print(out / "ask.txt")


def take(out, model):
    out = Path(out).resolve()
    pages = sorted({t["sheet"] for t in json.loads((out / "homes.json").read_text())})
    missing = [s for s in pages if not (out / "answers" / f"sheet-{s}.txt").exists()]
    if missing:
        sys.exit(f"no answer for sheets {missing}")
    keep(out, model, [(s, (out / "answers" / f"sheet-{s}.txt").read_text(), {}) for s in pages])


def place(out, model):
    """Gives each form the home it really shows, and leaves out those that could be a neighbor's."""
    out = Path(out).resolve()
    kept, forms, moved = placed(out, model)
    (out / "forms.json").write_text("[\n" + ",\n".join(json.dumps(t) for t in kept) + "\n]\n")
    print(len(kept), "of", len(forms), "forms surely belong to a home,", moved, "of them to another than the camera's place said")


def placed(out, model):
    import row
    homes, forms = json.loads((out / "homes.json").read_text()), json.loads(file_of(out, "read", model).read_text())
    kind = {b["seed"]: b["kind"] for p in out.glob("buildings-*.pkl") for b in pickle.loads(p.read_bytes())}
    kept = row.settle([dict(t, roof="flat" if kind.get(t["seed"]) == "flat" else "pitched") for t in homes], forms)
    first = {(t["sheet"], t["n"]): t["seed"] for t in homes}
    return kept, forms, sum(t["seed"] != first[t["sheet"], t["n"]] for t in kept)


def compare(out, base="claude-sonnet-5-6"):
    """A line for each model. Agreeing with another model is no proof of being right: somebody still has to look at the sheets."""
    out = Path(out).resolve()
    count = lambda t, *kinds: sum(p[0] in kinds for p in t["parts"])
    told = {json.loads(p.read_text())["model"]: json.loads(p.read_text()) for p in sorted(out.glob("cost-*.json"))}
    reads = {m: {(t["sheet"], t["n"]): t for t in json.loads(file_of(out, "read", m).read_text())} for m in told}
    print(f"{'model':32}{'read':>6}{'placed':>8}{'tokens':>9}{'dollars':>9}{'seconds':>9}  with {base}: same garage, same door, windows off by one at most, wall color close")
    for m, c in told.items():
        both = [(reads[m][k], reads[base][k]) for k in reads[m] if k in reads.get(base, {})] if m != base else []
        near = lambda a, b: a.get("wall") and b.get("wall") and np.abs(np.subtract(*([int(t["wall"].lstrip("#")[k:k + 2], 16) for k in (0, 2, 4)] for t in (a, b)))).max() < 40
        same = [lambda a, b: bool(count(a, "garage")) == bool(count(b, "garage")), lambda a, b: bool(count(a, "door")) == bool(count(b, "door")), lambda a, b: abs(count(a, "win", "arch") - count(b, "win", "arch")) < 2, near]
        agree = ", ".join(f"{sum(bool(q(a, b)) for a, b in both)}/{len(both)}" for q in same) if both else "-"
        print(f"{m:32}{c['read']:>6}{len(placed(out, m)[0]):>8}{c['tokens'] or '-':>9}{'-' if c['dollars'] is None else c['dollars']:>9}{c['seconds'] or '-':>9}  {agree}")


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
            # A thin roof however tall it was read, on two posts. What hangs over a shop is an awning and has none.
            wall.block(u0, u1, v0, min(max(v1, v0 + .2), v0 + .35), 1.4, trim)
            for u in (u0 + .1, u1 - .1) if t.get("roof") != "flat" else ():
                wall.m.box(*wall.at(u, 0, 1.3)[:2], .16, .16, -.3, v0, trim)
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
    if "only" in facts:
        forms = [t for t in forms if f"{t['sheet']}-{t['n']}" in facts["only"].split(",")]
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
    head = np.full((44, 1920, 3), 255, "u1")
    for n, words in enumerate(("Your photo", "Map today", "Map with this")):
        cv2.putText(head, words, (n * 640 + 14, 31), cv2.FONT_HERSHEY_SIMPLEX, .9, (40, 40, 40), 2, cv2.LINE_AA)
    rows = [head]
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
    if len(sys.argv) < 3:
        sys.exit(__doc__)
    dict(flat=flat, read=read, ask=asked, take=take, compare=compare, place=place, draw=draw, show=show)[sys.argv[1]](*sys.argv[2:])
