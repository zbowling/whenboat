"""Ordinary homes from a drive, with one short look each: code flattens their fronts onto one sheet, a model fills in a line a home, and code draws it.

homes.py flat WORK AREA I,J OUT VIDEO [from=S] [to=S] [also=VIDEO,...] [mount=D] [lean=D] [most=N] [keep=yes]   sheets of fronts along a part of a drive, in seconds: OUT/sheet-N.jpg and OUT/homes.json.
                                                                        keep=yes saves the cut views, to put sheets together again without the video
                                                                        also= names the other videos of the same drive, so that what they hide is hidden here too
homes.py flat WORK AREA I,J OUT PHOTOS [most=N] [turn=D]                 the same from street.py's folder of public photos. TURN as in street.py, for cameras that looked to the side
homes.py read OUT MODEL [at=N] [url=BASE] [key=NAME] [name=LABEL] [answer=short]   asks a model for each sheet, N at once, and writes OUT/read-MODEL.json, OUT/cost-MODEL.json and OUT/forms.json.
                                                                        Without url it runs the `claude` command. With it, any server that speaks OpenAI's chat format,
                                                                        also a local one, with the key from the environment variable NAME.
                                                                        LABEL takes MODEL's place in the files' names, to keep two reads by one model.
                                                                        answer=short asks the same for a line in a shorter form, answer=full for more kinds of parts;
                                                                        each has its own `question` number
homes.py ask OUT                                                        OUT/ask.txt, for an agent that reads the sheets itself and writes OUT/answers/sheet-N.txt
homes.py take OUT MODEL                                                 the same files as `read`, out of OUT/answers
homes.py compare OUT [MODEL]                                            what each model read and used, and how often it agrees with MODEL
homes.py place OUT MODEL                                                OUT/forms.json again from what MODEL read, without asking: each form at the home it really shows
homes.py draw WORK AREA I,J OUT TILES                                   builds the square with those fronts in a scratch folder, TILES, and without them in TILES-before
homes.py show WORK AREA I,J OUT TILES [most=N | only=S-N,S-N] [blur=yes]   OUT/show.jpg: the photo, the map before and the map after, side by side,
                                                                        for some homes or for the ones named by sheet and number.
                                                                        Blur people and vehicles in any picture that leaves the project

homes.py add OUT [out=6-5,7-1]                                       puts OUT/forms.json in seen/homes.json, which every build of the map reads

README.md beside this file has the form. Homes within 400 m of a drive's first and last point, and of the parts that VIDEO's .skip.json hides, are left out: a drive often starts at somebody's home."""
import base64, hashlib, json, math, os, pickle, re, subprocess, sys, tempfile, time, zlib
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import cv2, numpy as np, shapely as sh

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE.parent), str(HERE), str(HERE.parent / "review")]
import frame as f, front, homefronts, job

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
{"n":1,"ends":[x0,x1],"foot":z,"top":z,"roof":"flat|gable|hip","gables":[[x0,x1,peak]],"door":"seen|guessed|hidden|side","wall":"rrggbb","trim":"rrggbb","parts":[["win",x0,x1,z0,z1],["door",x0,x1,z0,z1,"rrggbb"],["garage",x0,x1,z0,z1,"rrggbb"],["bay",x0,x1,z0,z1],["porch",x0,x1,z0,z1],["steps",x0,x1,z0,z1],["brick",x0,x1,z0,z1,"rrggbb"]]}
ends: where its walls really start and stop on the ruler. foot: z where the wall meets the ground. top: z of the eaves, or of a flat roof's edge. Above a front gable it is where the slanted edges start, not the peak.
gables: each triangle of wall that faces the street, from where its slanted edges start on the left and right to the z of its peak. A small one over a porch or a bay counts, also beside a hipped or flat roof. [] if there is none.
parts: go through the front floor by floor from the ground up, each from left to right, and then the gables. Give every window, door and garage door that you see, in ruler metres, at most 20. Attic windows and vents in a gable are "win" with z above top. Windows side by side in one frame are one "win". An arched window is "arch". A bay stands out from the wall and includes its windows. A porch is the roof over a door, from its underside to its top. Put parts that a tree or car hides only where the rest of the front makes them certain.
The front door, which is easy to get wrong:
- It starts at the floor of its porch or landing, or at the top of the steps, and is 1.9 to 2.6 m tall and 0.8 to 1.3 m wide (a double one up to 2). Glass with a sill and wall under it is a window, however tall.
- Look at the top of the steps, under the porch roof, in an arch or a recess, and behind railings, in all three pictures. An opening that is dark because it is deep is where the door is.
- Nearly every home has one. Give a second only where you see two doors, as on a duplex. A door that belongs to the neighbor or to a side fence doesn't count.
- "door": "seen" if you see it; "guessed" if only its steps, path or porch show where it is, and then put it there; "side" if the steps or path go around a corner; "hidden" if nothing shows where it is. With "side" and "hidden" leave it out of parts.
Colors are the paint in sunlight, not in shade. Leave out a home whose front is mostly hidden or that you can't tell from its neighbor: a wrong line is worse than none.
Before you answer, check each line: no door with wall under it, no window that reaches the ground, no garage narrower than 2 m, and every part between the ends."""

# The same question with a shorter answer: whole centimetres in a fixed order, one letter for each word, and nothing that has its usual value.
LONG = ASK[ASK.index("Answer with one line"):ASK.index("ends: where")]
SHORT = ASK.replace(LONG, """Answer with one line of text for each home you can read and nothing else. Every length is in whole centimetres on the ruler. A line is a head and then the parts, each after a semicolon:
n x0 x1 foot top roof door wall trim; letter x0 x1 z0 z1; letter x0 x1 z0 z1 color; ...
n: the number of the home. x0 x1: its ends. roof: f flat, g gable, h hip. door: s seen, g guessed, h hidden, e side. wall, trim: rrggbb.
Letters of parts: w win, a arch, d door, g garage, b bay, p porch, s steps, k brick, and ^ for a gable with only x0 x1 peak. Give a color to d, g and k only.
Example: 3 20 790 0 620 g s d8cfc0 ffffff; ^ 20 790 890; s 90 250 0 110; d 120 215 110 330 5a2b1c; w 340 520 120 270
""")
# The same question with more to tell: a wall that hides the roof, other paint on a part of the wall, moldings, balconies and awnings.
FULL = ASK
for was, now in (('"roof":"flat|gable|hip",', '"roof":"flat|gable|hip","front":"plain|false","skin":"boards|shingles|stucco|brick",'),
                 ('["brick",x0,x1,z0,z1,"rrggbb"]', '["band",x0,x1,z0,z1,"rrggbb"],["balcony",x0,x1,z0,z1],["awning",x0,x1,z0,z1,"rrggbb"],["cornice",x0,x1,z0,z1]'),
                 ("parts: go through", """front: "false" where the wall goes up past the roof behind it to a level edge, often with a heavy molding, so that the roof can't be seen: top is then that edge. Else "plain".
skin: what most of the wall is made of.
parts: go through"""),
                 (" Put parts that a tree", """ A band is a part of the wall, such as the whole ground floor, in a clearly different paint or material than "wall": a brick base, a shingled or darker upper floor. Shade is no band. A balcony is an open floor upstairs, from its floor to the top of its rail. A porch of two stories is a balcony and two porches, one roof over each floor. An awning is cloth or metal over a window or a shop's door. A cornice is a heavy molding at the top of the wall or between two floors; leave out thin ones. Put parts that a tree"""),
                 ("at most 20", "at most 24")):
    assert FULL.count(was) == 1, was
    FULL = FULL.replace(was, now)
QUESTIONS = dict(long=ASK, short=SHORT, full=FULL)
LETTERS = dict(w="win", a="arch", d="door", g="garage", b="bay", p="porch", s="steps", k="brick")


def maps_of(work, out):
    """The folder with the maps."""
    data = work / "data"
    if not (data / "inland.wkt").exists():
        # Only make.py, with every area's maps, can tell where land goes on without tiles. A line that is nowhere near stands in for it, in a folder of this run's own.
        data = out / "data"
        data.mkdir(parents=True, exist_ok=True)
        for p in (work / "data").iterdir():
            if not (data / p.name).exists():
                (data / p.name).symlink_to(p.resolve())
        if not (data / "inland.wkt").exists():
            (data / "inland.wkt").write_text("MULTILINESTRING ((900000 900000, 900100 900000))")
    return data


def built(work, area, square, out, tiles=None, homes=None):
    """Runs build.py on one square, with the homes of a file like seen/homes.json, or with that one. Without `tiles` it stops once it knows the buildings and returns them."""
    data = maps_of(work, out)
    path = out / f"buildings-{area}-{square.replace(',', '-')}.pkl"
    if tiles is None and path.exists():
        return pickle.loads(path.read_bytes())
    code = ("import sys,runpy;sys.path[:0]=[{0!r},{1!r}];import homes;{2};sys.argv=['build.py',{3!r},{4!r},{5!r},{6!r},{7!r}];"
            "runpy.run_path({0!r}+'/build.py',run_name='__main__')").format(str(HERE.parent), str(HERE), "pass" if tiles else f"homes.stop({str(path)!r})", str(data), str(work / "scans"), str(tiles or out / "none"), area, square)
    (tiles or out / "none").mkdir(parents=True, exist_ok=True)
    done = subprocess.run([sys.executable, "-c", code], capture_output=True, text=True, env=dict(os.environ, BAY_HOMES=str(homes or homefronts.FILE)))
    if done.returncode or tiles is None and not path.exists():
        sys.exit(done.stderr[-2000:])
    print("".join(line + "\n" for line in done.stdout.splitlines() if line.startswith("no wall")), end="")
    return pickle.loads(path.read_bytes()) if tiles is None else None


def stop(path):
    """Inside build.py: saves its buildings and ends."""
    import close

    def build(world, grid, box, found, *rest):
        Path(path).write_bytes(pickle.dumps(found))
        os._exit(0)
    close.build = build


def street_side(b, path, shapes):
    """The wall that the drive passes: the one nearest to it that faces it with nothing in between."""
    best = None
    for a, c, high in homefronts.sides(b):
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
    if source.is_file() and facts.get("blur") != "no" and not os.environ.get("BAY_YOLOX"):
        sys.exit("set BAY_YOLOX, so that people and vehicles never win over a wall, or say blur=no if the pictures stay with the person who filmed them")
    everything = built(work, area, square, out)
    tree = sh.STRtree([b["outline"].buffer(-.5) for b in everything])
    found = [b for b in everything if b["kind"] in ("home", "flat") and b["outline"].area < 420 and b["top"] < 14]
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
    # What one video hides is hidden in all of the drive's.
    hide = [footage.track(Path(p))["private"] for p in facts.get("also", "").split(",") if p] if drive else []
    private = np.vstack([drive["private"], *hide]) if drive else np.empty((0, 2))
    todo = []
    for b in found:
        if len(private) and np.linalg.norm(private - b["middle"], axis=1).min() < AWAY:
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
    # Saved views are for these homes of this drive only: a part that is hidden since then must not come back with them.
    saved, same = out / "views.pkl", sameness(source, todo, private, facts)
    was = pickle.loads(saved.read_bytes()) if facts.get("keep") == "yes" and saved.exists() else ()
    if len(was) == 3 and was[0] == same:
        todo, views = was[1:]
    else:
        # Pictures of an earlier run may show what is hidden by now.
        for p in (saved, *out.glob("home-*.png"), *out.glob("sheet-*.jpg")):
            p.unlink(missing_ok=True)
        views = driven(todo, drive, source, facts, spot, at_once) if drive else [pictured(t, photos, names, path, source, spot, float(facts.get("turn", 0))) for t in todo]
    if facts.get("keep") == "yes":
        saved.write_bytes(pickle.dumps((same, todo, views)))
    hide = None
    if os.environ.get("BAY_YOLOX") and facts.get("blur") != "no":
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


def sameness(source, todo, private, facts=()):
    """What has to be unchanged for saved views to be used again: the file, the homes, how the camera stood, and what of the drive is hidden."""
    import footage
    told = source if source.is_file() else source / "photos.json"
    return hashlib.sha256(repr((source.name, told.stat().st_size, told.stat().st_mtime_ns, footage.skips(source), [(t["seed"], t["a"], t["b"], t["k"], t["tall"], t["foot"]) for t in todo],
                                [dict(facts).get(k) for k in ("mount", "lean", "turn", "from")],
                                np.asarray(private).round(2).tolist())).encode()).hexdigest()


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
            try:
                whole, kind = footage.frames(source, drive["told"], round(when, 3), Path(tmp))
            except footage.Skipped:
                return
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
    # Without the view from opposite there is nothing to line the others up with.
    return [some[:1] + [v for v in some[1:] if v is not None] if some[0] is not None else None for some in out]


def pictured(t, photos, names, path, source, spot, turn=0.):
    """The same from public photos: the best three of a wall, or None. `turn` is how far clockwise from the way of travel the cameras looked."""
    import street
    a, b, views = np.array(t["a"]) + front.SHIFT, np.array(t["b"]) + front.SHIFT, []
    for k in np.argsort(np.linalg.norm(path - (np.array(t["a"]) + t["b"]) / 2, axis=1))[:14]:
        p = photos[names[k]]
        told = dict(at=p["at"], look=(p["way"] + turn) % 360, up=0, fov=p.get("fov", street.FOV), eye=1.6)
        good = front.onto(told, (1600, 1200), a, b, t["tall"], t["foot"], spot)[1]
        if good >= .01:
            views.append((good, told, names[k], p))
    out, plain = [], front.OVER
    for _, told, name, p in sorted(views, key=lambda v: -v[0])[:3]:
        file = street.fetch(source, name, p)
        im = cv2.imread(str(file)) if file else None
        if im is None:
            continue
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


def ask(path, model, question=ASK):
    """One question with one picture to the `claude` command, without tools: returns the answer and what was used."""
    told = dict(type="user", message=dict(role="user", content=[
        dict(type="image", source=dict(type="base64", media_type="image/jpeg", data=base64.b64encode(path.read_bytes()).decode())), dict(type="text", text="Read this sheet.")]))
    with tempfile.TemporaryDirectory() as empty:
        done = subprocess.run(["claude", "-p", "--model", model, "--system-prompt", question, "--tools", "", "--strict-mcp-config", "--setting-sources", "", "--no-session-persistence",
                               "--input-format", "stream-json", "--output-format", "stream-json", "--verbose"],
                              input=json.dumps(told) + "\n", capture_output=True, text=True, cwd=empty)
    last = [json.loads(line) for line in done.stdout.splitlines() if line.startswith("{")]
    last = next((r for r in reversed(last) if r.get("type") == "result"), None)
    if not last or last.get("is_error"):
        sys.exit(f"{path.name}: {(last or {}).get('result') or done.stderr[-500:] or done.stdout[-500:]}")
    return last["result"], dict({k: last["usage"].get(k) or 0 for k in KEYS}, dollars=last.get("total_cost_usd"))


def ask_server(path, model, url, key, question=ASK):
    """The same question in OpenAI's chat format."""
    import requests
    picture = "data:image/jpeg;base64," + base64.b64encode(path.read_bytes()).decode()
    r = requests.post(url.rstrip("/") + "/chat/completions", headers={"Authorization": f"Bearer {os.environ[key]}"} if key else {}, timeout=600, json=dict(model=model, messages=[
        dict(role="system", content=question), dict(role="user", content=[dict(type="image_url", image_url=dict(url=picture)), dict(type="text", text="Read this sheet.")])]))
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
        elif re.match(r"\d+( -?\d+){4} ", line) and (told := spelled(line)):
            yield told


def spelled(line):
    """A line of the short answer as the long one would have it, or None. A part that doesn't fit its letter is left out."""
    head, *rest = (s.split() for s in line.split(";") if s.strip())
    roof, door, told = dict(f="flat", g="gable", h="hip"), dict(s="seen", g="guessed", h="hidden", e="side"), {}
    metres = lambda words: [int(w) / 100 for w in words]
    try:
        x0, x1, foot, top = metres(head[1:5])
        told = dict(n=int(head[0]), ends=[x0, x1], foot=foot, top=top, roof=roof[head[5]], door=door[head[6]], gables=[], parts=[])
        told |= dict(zip(("wall", "trim"), head[7:9]))
    except (ValueError, KeyError, IndexError):
        return None
    for letter, *words in rest:
        try:
            if letter == "^" and len(words) == 3:
                told["gables"].append(metres(words))
            elif len(words) in (4, 5):
                told["parts"].append([LETTERS[letter], *metres(words[:4]), *words[4:]])
        except (ValueError, KeyError):
            pass
    return told


def usable(t):
    """Whether a line has numbers and colors where the drawing needs them. Parts that don't are taken out of it."""
    number = lambda v: isinstance(v, (int, float)) and not isinstance(v, bool)
    paint = lambda v: isinstance(v, str) and re.fullmatch(r"#?[0-9a-fA-F]{6}", v)
    try:
        ok = all(map(number, (*t["ends"], t["foot"], t["top"]))) and len(t["ends"]) == 2 and t["ends"][1] - t["ends"][0] > 2 and t["top"] - t["foot"] > 1.5
    except (KeyError, TypeError):
        return False
    t["parts"] = [p for p in (t.get("parts") if isinstance(t.get("parts"), list) else []) if isinstance(p, list) and len(p) in (5, 6) and all(map(number, p[1:5])) and (len(p) == 5 or paint(p[5]))]
    t["gables"] = [g for g in (t.get("gables") if isinstance(t.get("gables"), list) else []) if isinstance(g, list) and len(g) == 3 and all(map(number, g)) and g[1] - g[0] > 1 and g[2] - t["foot"] > 2.5] if ok else []
    for k in ("wall", "trim"):
        if not paint(t.get(k)):
            t.pop(k, None)
    return ok


def file_of(out, kind, model):
    return Path(out) / f"{kind}-{re.sub(r'[^A-Za-z0-9.]+', '-', model)}.json"


def keep(out, model, answers, seconds=None, name=None, question=ASK):
    """Sorts the answers, (sheet, text, what was used), to the homes and writes them down."""
    homes, name = {(t["sheet"], t["n"]): t for t in json.loads((out / "homes.json").read_text())}, name or model
    forms, lost = {}, []
    for s, text, _ in answers:
        # Lines that were meant as a home and can't be used.
        lost.append(sum(bool(re.match(r'\s*(\{|\d+ -?\d)', line)) for line in text.splitlines()) - sum(homes.get((s, t.get("n"))) is not None and usable(t) for t in lines_of(text)))
        for told in lines_of(text):
            if (t := homes.get((s, told.get("n")))) and usable(told):
                forms[s, told["n"]] = dict(told, seed=t["seed"], a=t["a"], b=t["b"], tall=t["tall"], sheet=s)
    file_of(out, "read", name).write_text("[\n" + ",\n".join(json.dumps(t) for t in forms.values()) + "\n]\n")
    used = {k: sum(u.get(k) or 0 for _, _, u in answers) for k in KEYS}
    spent = [u.get("dollars") for _, _, u in answers]
    total = dict(model=name, question=zlib.crc32(question.encode()) % 10000, letters=sum(len(a) for _, a, _ in answers), lost=sum(lost), sheets=len(answers), homes=len(homes), read=len(forms), **used, tokens=sum(used.values()) or None, dollars=None if None in spent else round(sum(spent), 4), seconds=seconds)
    file_of(out, "cost", name).write_text(json.dumps(total) + "\n")
    print(json.dumps(total))
    place(out, name)


def read(out, model, *rest):
    out, facts = Path(out).resolve(), dict(a.split("=", 1) for a in rest)
    pages = sorted({t["sheet"] for t in json.loads((out / "homes.json").read_text())})
    began = time.time()
    question = QUESTIONS[facts.get("answer", "long")]
    one = (lambda p: ask_server(p, model, facts["url"], facts.get("key"), question)) if "url" in facts else lambda p: ask(p, model, question)
    with ThreadPoolExecutor(int(facts.get("at", 8))) as pool:
        made = list(pool.map(lambda s: one(out / f"sheet-{s}.jpg"), pages))
    for s, (text, _) in zip(pages, made):
        (out / "answers").mkdir(exist_ok=True)
        file_of(out / "answers", f"sheet-{s}", facts.get("name") or model).with_suffix(".txt").write_text(text)
    keep(out, model, [(s, *m) for s, m in zip(pages, made)], round(time.time() - began, 1), facts.get("name"), question)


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
    kept, forms, moved, lines = placed(out, model)
    (out / "forms.json").write_text("[\n" + ",\n".join(json.dumps(t) for t in kept) + "\n]\n")
    print(len(kept), "of", len(forms), "forms surely belong to a home,", moved, "of them to another than the camera's place said")
    file_of(out, "place", model).write_text("[\n" + ",\n".join(json.dumps(t) for t in lines) + "\n]\n")
    for t in lines:
        if t["why"] not in ("sure", "narrow"):
            print(f"  {t['sheet']}-{t['n']} left out: {WHY[t['why']]}".format(**t))


WHY = dict(other="another wall is only {other} worse, and it takes more than 4", weak="read {read} m wide where the wall has {wall}, only {none} better than no wall at all", none="no wall fits, read {read} m wide", height="the wall on the map is {tall} m high, a story more or less than what was read")


def placed(out, model):
    import row
    homes, forms = json.loads((out / "homes.json").read_text()), json.loads(file_of(out, "read", model).read_text())
    kind = {b["seed"]: b["kind"] for p in out.glob("buildings-*.pkl") for b in pickle.loads(p.read_bytes())}
    kept, lines = row.settle([dict(t, roof="flat" if kind.get(t["seed"]) == "flat" else "pitched") for t in homes], forms)
    first = {(t["sheet"], t["n"]): t["seed"] for t in homes}
    return kept, forms, sum(t["seed"] != first[t["sheet"], t["n"]] for t in kept), lines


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


def draw(work, area, square, out, tiles):
    work, out, tiles = (Path(p).resolve() for p in (work, out, tiles))
    mine = [homefronts.entry(t) for t in json.loads((out / "forms.json").read_text())]
    homefronts.save(homefronts.merged(homefronts.load(), mine), out / "seen.json")
    maps_of(work, out)  # once, before two builds look for it
    with ThreadPoolExecutor(2) as pool:
        list(pool.map(lambda a: built(work, area, square, out, *a), ((tiles, out / "seen.json"), (Path(f"{tiles}-before"), None))))
    print(len(mine), "fronts drawn")


def add(out, *rest):
    """Puts the forms in the file that the generator reads, in place of what it has for the same walls. `out=` leaves out homes that a look at the photos found wrong."""
    wrong = set(dict(a.split("=", 1) for a in rest).get("out", "").split(",")) - {""}
    forms = {f"{t['sheet']}-{t['n']}": t for t in json.loads((Path(out) / "forms.json").read_text())}
    if lost := wrong - set(forms):
        sys.exit(f"no home {', '.join(sorted(lost))} in forms.json")
    mine, there = [homefronts.entry(t) for k, t in forms.items() if k not in wrong], homefronts.load(homefronts.FILE)
    homefronts.save(homefronts.merged(there, mine))
    print(len(mine), "homes added to the", len(there), "in", homefronts.FILE)


def show(work, area, square, out, tiles, *rest):
    import footage, serve
    work, out, tiles = (Path(p).resolve() for p in (work, out, tiles))
    facts = dict(a.split("=", 1) for a in rest)
    most = int(facts.get("most", 8))
    forms, name = json.loads((out / "forms.json").read_text()), f"{area}-{square.replace(',', '-')}"
    if "only" in facts:
        forms = [t for t in forms if f"{t['sheet']}-{t['n']}" in facts["only"].split(",")]
    if not forms:
        sys.exit("no home to show: forms.json has none of them")
    else:
        forms = [forms[k] for k in np.unique(np.linspace(0, len(forms) - 1, most).astype(int))] if forms else []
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
    dict(flat=flat, read=read, ask=asked, take=take, compare=compare, place=place, draw=draw, show=show, add=add)[sys.argv[1]](*sys.argv[2:])
