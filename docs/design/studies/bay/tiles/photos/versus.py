"""Compares two sets of home fronts read by homes.py (README.md), home by home, and tells three kinds of mistakes apart: what the model read, which house it was put on, and how it was drawn.

python3 photos/versus.py list OUT[@MODEL] OUT[@MODEL]        what they disagree about, the most first; writes versus.json in the second folder
python3 photos/versus.py mark OUT[@MODEL] 1-4 read=ok house=ok drawn=wrong why=...    what somebody saw: ok, wrong or unsure for each
python3 photos/versus.py score OUT[@MODEL]                   counts those marks
python3 photos/versus.py show WORK AREA I,J OUT[@MODEL] OUT[@MODEL] BEFORE TILES TILES PICTURE.jpg [only=1-4,2-3] [from=0] [most=8]

`show` puts the photo, the map today and both sets side by side, all three map pictures from one camera with whatever stands over 2.7 m before the wall cut away. BEFORE and TILES are folders that homes.py draw wrote.
Keep what it writes outside the repository: it holds photos of homes."""
import json, math, sys
from pathlib import Path
import numpy as np

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE.parent), str(HERE.parent / "review"), str(HERE)]
import homes, openings

FLOOR = 2.8   # metres from one floor to the next, to name floors by
SAME = .8     # metres that the same opening may lie apart in two readings
WEIGHT = dict(read=5, placed=5, garage=4, door=3, steps=2, bay=2, gable=2, attic=1, win=1, porch=1, color=1)
SEEN = "ok", "wrong", "unsure"


def side(name):
    """The folder and model that OUT[@MODEL] names. Without a model there has to be one only."""
    folder, _, model = name.partition("@")
    out = Path(folder).resolve()
    have = {json.loads(p.read_text())["model"] for p in out.glob("cost-*.json")}
    if not model and len(have) != 1:
        sys.exit(f"{folder} has {sorted(have)}: name one as {folder}@MODEL")
    return out, model or have.pop()


def load(out, model):
    """Every home of a folder by its number: its form as read, and the line about its place."""
    key = lambda t: f"{t['sheet']}-{t['n']}"
    told = {key(t): dict(home=t, form=None, place=None) for t in json.loads((out / "homes.json").read_text())}
    for t in json.loads(homes.file_of(out, "read", model).read_text()):
        told[key(t)]["form"] = t
    for t in homes.placed(out, model)[3]:
        told[key(t)]["place"] = t
    return told


def level(t):
    """A form's openings with its own left end and ground as zero, each with its floor, and what the checks of openings.py said."""
    parts = [dict(kind=p[0], x=(p[1] + p[2]) / 2 - t["ends"][0], wide=abs(p[2] - p[1]), z0=min(p[3:5]) - t["foot"], z1=max(p[3:5]) - t["foot"], color=p[5] if len(p) > 5 else None) for p in t["parts"]]
    for p in parts:
        p["floor"] = "attic" if p["z0"] > t["top"] - t["foot"] - .2 else int(max(0, (p["z0"] + p["z1"]) / 2) // FLOOR)
    return parts, [code for code, *_ in openings.check(t)[1]]


def pairs(one, two):
    """The openings of both that are the same one, nearest first, and those that only one has."""
    near = sorted((abs(p["x"] - q["x"]), i, j) for i, p in enumerate(one) for j, q in enumerate(two) if (p["floor"] == q["floor"] or abs(p["z0"] + p["z1"] - q["z0"] - q["z1"]) < 2) and abs(p["x"] - q["x"]) < max(SAME, (p["wide"] + q["wide"]) / 4))
    a, b, both = set(range(len(one))), set(range(len(two))), []
    for _, i, j in near:
        if i in a and j in b:
            a.remove(i), b.remove(j), both.append((one[i], two[j]))
    return both, [one[i] for i in sorted(a)], [two[j] for j in sorted(b)]


def paint(t, k):
    return np.array([int(t[k].lstrip("#")[n:n + 2], 16) for n in (0, 2, 4)]) if t.get(k) else None


def differ(one, two):
    """What two readings of a home disagree about, as (kind, words)."""
    out, (a, b) = [], (one["form"], two["form"])
    if not a or not b:
        return [] if a is b else [("read", f"only the {'first' if a else 'second'} read it")]
    at = lambda p: f"{'attic' if p['floor'] == 'attic' else 'floor ' + str(p['floor'])} at {p['x']:.1f} m"
    (pa, ca), (pb, cb) = level(a), level(b)
    for kind, kinds in dict(garage=["garage"], door=["door"], bay=["bay"], porch=["porch"], steps=["steps"], win=["win", "arch"]).items():
        _, mine, yours = pairs(*([p for p in parts if p["kind"] in kinds] for parts in (pa, pb)))
        for p, who in [(p, "first") for p in mine] + [(p, "second") for p in yours]:
            out.append(("attic" if kind == "win" and p["floor"] == "attic" else kind, f"{p['kind']} on {at(p)} only in the {who}"))
    for p, q in pairs(*([p for p in parts if p["kind"] == "garage"] for parts in (pa, pb)))[0]:
        if abs(p["wide"] - q["wide"]) > .8:
            out.append(("garage", f"garage {p['wide']:.1f} or {q['wide']:.1f} m wide"))
    if len(a.get("gables", [])) != len(b.get("gables", [])):
        out.append(("gable", f"{len(a.get('gables', []))} or {len(b.get('gables', []))} gables"))
    for k in ("wall", "trim"):
        if (p := paint(a, k)) is not None and (q := paint(b, k)) is not None and np.abs(p - q).max() >= 40:
            out.append(("color", f"{k} {a[k]} or {b[k]}"))
    for codes, who in ((ca, "first"), (cb, "second")):
        out += [("steps", f"the {who}'s steps lead to no entrance")] * any(c in ("steps-blind", "steps-entry") for c in codes)
    good = [t["place"] and t["place"]["why"] in ("sure", "narrow") for t in (one, two)]
    if good[0] != good[1]:
        out.append(("placed", f"only the {'first' if good[0] else 'second'} is placed; the other: {reason(two if good[0] else one)}"))
    return out


def reason(t):
    """Why a home isn't on the map, in a few words, or nothing if it is."""
    if not t["form"]:
        return "not read"
    line = t["place"]
    return None if line and line["why"] in ("sure", "narrow") else homes.WHY[line["why"]].format(**line) if line else "no line about its place"


def rank(one, two):
    told = {k: differ(one[k], two[k]) for k in one if k in two}
    return dict(sorted(told.items(), key=lambda kv: -sum(WEIGHT[kind] for kind, _ in kv[1])))


def list_(first, second):
    one, two = (load(*side(s)) for s in (first, second))
    told = rank(one, two)
    both = [k for k in told if one[k]["form"] and two[k]["form"]]
    for name, t in ((first, one), (second, two)):
        print(f"{name}: {sum(bool(v['form']) for v in t.values())} read, {sum(reason(v) is None for v in t.values())} placed, of {len(t)}")
    print(f"of the {len(both)} that both read, no difference in: " + ", ".join(f"{kind} {sum(all(w != kind for w, _ in told[k]) for k in both)}" for kind in WEIGHT if kind != "read"))
    for k, words in told.items():
        if words:
            print(f"{k}: " + "; ".join(w for _, w in words))
    (side(second)[0] / "versus.json").write_text(json.dumps(told, indent=1) + "\n")


def marks(out, model):
    path = homes.file_of(out, "marks", model)
    return path, json.loads(path.read_text()) if path.exists() else {}


def mark(name, home, *facts):
    out, model = side(name)
    path, told = marks(out, model)
    if home not in load(out, model):
        sys.exit(f"no home {home} in {name}")
    facts = dict(a.split("=", 1) for a in facts)
    wrong = [f"{k}={v}" for k, v in facts.items() if k not in ("read", "house", "drawn", "why") or k != "why" and v not in SEEN]
    if wrong:
        sys.exit(f"read, house and drawn take {', '.join(SEEN)}, and why takes words; not {wrong}")
    told[home] = told.get(home, {}) | facts
    path.write_text(json.dumps(told, indent=1) + "\n")


def score(name):
    """A home is right when all three are. What nobody looked at is counted as such."""
    out, model = side(name)
    told, (_, seen) = load(out, model), marks(out, model)
    on = [k for k, t in told.items() if reason(t) is None]
    count = lambda what, v: [k for k in on if seen.get(k, {}).get(what) == v]
    right = [k for k in on if all(seen.get(k, {}).get(w) == "ok" for w in ("read", "house", "drawn"))]
    print(f"{name}: {sum(bool(t['form']) for t in told.values())} read, {len(on)} placed, {len(right)} right")
    for what, words in dict(house="on the wrong house", read="read wrong by the model", drawn="drawn wrong by the code").items():
        print(f"  {words}: {len(count(what, 'wrong'))} {count(what, 'wrong')}, unsure: {len(count(what, 'unsure'))} {count(what, 'unsure')}")
    print(f"  not looked at: {[k for k in on if len({'read', 'house', 'drawn'} & set(seen.get(k, {}))) < 3]}")


def views(t, ground, frame):
    """The camera that looks straight at a home's wall."""
    a, b = np.array(t["a"]), np.array(t["b"])
    middle, along = (a + b) / 2, (b - a) / np.linalg.norm(b - a)
    wide = (np.linalg.norm(b - a) + 7) * .4 / frame.SCALE
    return (f"x={middle[0] / frame.SCALE:.7f}&z={-middle[1] / frame.SCALE:.7f}&y={float(ground(middle[:1], middle[1:])[0]) + wide * .4:.7f}&w=1800&h=1240&zoom={1 / wide:.1f}"
            f"&look={math.degrees(math.atan2(-along[1], along[0])) % 360:.1f}&tilt=8&before=2.7")


def show(work, area, square, first, second, before, *rest):
    import cv2, tempfile, frame, job, serve
    (left, right, picture), facts = [a for a in rest if "=" not in a], dict(a.split("=", 1) for a in rest if "=" in a)
    one, two = (load(*side(s)) for s in (first, second))
    told = rank(one, two)
    only = facts["only"].split(",") if "only" in facts else list(told)[int(facts.get("from", 0)):][:int(facts.get("most", 8))]
    if lost := [k for k in only if k not in told]:
        sys.exit(f"no home {lost}")
    _, ground = job.ground(Path(work).resolve(), area)
    name = f"{area}-{square.replace(',', '-')}"
    with tempfile.TemporaryDirectory() as tmp:
        tmp, jobs = Path(tmp), []
        for n, folder in enumerate((before, left, right)):
            mine, tiles = serve.stand(Path(folder).resolve(), [name])
            jobs += [dict(query=views(one[k]["home"], ground, frame) + mine, tiles=tiles, out=str(tmp / f"{k}-{n}.png")) for k in only]
        serve.shoot(jobs, tmp)
        words = lambda im, text, x, y, size=.8, color=(40, 40, 40): cv2.putText(im, text, (x, y), cv2.FONT_HERSHEY_SIMPLEX, size, color, 2, cv2.LINE_AA)
        head = np.full((44, 2560, 3), 255, "u1")
        for n, text in enumerate(("Photo", "Map today", first.rstrip("/").split("/")[-1], second.rstrip("/").split("/")[-1])):
            words(head, text, n * 640 + 14, 31)
        rows = [head]
        for k in only:
            cells = [np.full((440, 640, 3), 255, "u1")]
            photo = cv2.imread(str(side(first)[0] / f"home-{k}.png"))
            if photo is not None:
                size = min(640 / photo.shape[1], 440 / photo.shape[0])
                photo = cv2.resize(photo, None, fx=size, fy=size, interpolation=cv2.INTER_AREA)
                cells[0][:photo.shape[0], :photo.shape[1]] = photo
            # The page doesn't come closer than this, so the middle is cut out.
            cells += [cv2.imread(str(tmp / f"{k}-{n}.png"))[340:780, 580:1220].copy() for n in range(3)]
            for cell, t in zip(cells[2:], (one[k], two[k])):
                if why := reason(t):
                    cell[400:] = 255
                    words(cell, why if why == "not read" else "left out: " + why, 10, 426, .45, (0, 0, 200))
            line = np.full((30, 2560, 3), 235, "u1")
            words(line, f"{k}  " + "; ".join(w for _, w in told[k])[:200], 10, 21, .55)
            rows += [line, np.hstack(cells)]
        cv2.imwrite(picture, np.vstack(rows), [cv2.IMWRITE_JPEG_QUALITY, 88])


if __name__ == "__main__":
    if len(sys.argv) < 3:
        sys.exit(__doc__)
    dict(list=list_, mark=mark, score=score, show=show)[sys.argv[1]](*sys.argv[2:])
