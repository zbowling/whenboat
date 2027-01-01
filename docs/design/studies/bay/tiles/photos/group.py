"""Tests several submissions together: what each does to the map, and pictures of it before and after.

group.py test QUEUE WORK OUT [NAME ...]          check, build and picture all submitted jobs, or the ones named
group.py back QUEUE NAME by=words FILE why       send a job back to its maker, with a picture (or -) and what is wrong
group.py accept QUEUE NAME by=words              a job is good
group.py collect QUEUE REPOSITORY OUT            copy the accepted drawings and their lines of spots.json into a checkout
group.py pack OUT REPOSITORY FACTS               pack the tiles that `test` built into a checkout, under the map's next revision

`test` sends back by itself what a rule catches: a drawing that does more than draw, two that stand in each other, or anything `wrong`.
The rest waits for someone to look at OUT/NAME.jpg. Nothing in the repository changes but by `collect` and `pack`.
FACTS is a folder with the .json of every tile on the map, and the .mass.glb of those that share a block of the farthest view with a changed one."""
import filecmp, hashlib, json, math, os, re, shutil, struct, subprocess, sys, tempfile, time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE.parent), str(HERE.parent / "review"), str(HERE)]
import frame as f, job, landmarks, serve

W, H = 760, 560
TILES = HERE.parents[5] / "web/brand/bay/tiles"


def send(queue, name, by, picture, why):
    told = job.read(queue / name)
    if picture and picture != "-":
        (queue / name / "review").mkdir(exist_ok=True)
        shutil.copy(picture, queue / name / "review" / f"{len(told['history']):02}{Path(picture).suffix}")
    job.note(told, "returned", by, why)
    job.write(queue / name, told)
    print(name, "returned:", why)


def stands(mark):
    """Where its walls are, a little inside. Sites have a margin, so those of attached buildings overlap."""
    return (mark.place(mark.code.OUTLINE) if hasattr(mark.code, "OUTLINE") else mark.site).buffer(-.1)


def rules(work, queue, names):
    """What can be told without building anything: {name: what is wrong}, and the landmarks of the others."""
    wrong, marks = {}, {}
    ours = {p.stem for p in (HERE.parent / "landmarks").glob("*.py")} - {"kit", "__init__"}
    landmarks.only = None
    there = {n: landmarks.Landmark(n) for n in ours}
    old = {n: there.pop(n) for n in names if n in there}  # what a submission takes the place of
    kept = f.kept()
    # The first to submit keeps its place.
    for name in sorted(names, key=lambda n: job.read(queue / n)["history"][-1]["at"]):
        path, told, bad = queue / name / f"{name}.py", job.read(queue / name), []
        bad += job.lint(path)
        if not bad and job.sha(path) != told.get("drawing"):
            bad.append("the drawing changed after it was submitted")
        if not bad:
            mark, _, _, score = job.measured(work, queue / name, told)
            bad += [w for w in score["wrong"] if w not in told.get("excused", {})]
            bad += [f"it stands in {n}" for n, m in {**there, **marks}.items() if n != name and stands(m).intersection(stands(mark)).area > 1]
            if kept.intersection(mark.site).area > 1:
                bad.append("it stands on ground kept for a model of the map's own (KEEP in frame.py)")
            if mark.site.area > 40000:
                bad.append("its site is larger than 4 hectares")
        if bad:
            wrong[name] = bad
        else:
            marks[name] = mark
    # A building that goes back leaves the one of the repository in its place, and another may have counted on its ground.
    todo = [n for n in old if n in wrong]
    while todo:
        kept_, todo = old[todo[0]], todo[1:]
        for name in [n for n, m in marks.items() if stands(m).intersection(stands(kept_)).area > 1]:
            wrong[name] = [f"it stands in {kept_.name}"]
            del marks[name]
            todo += [name] if name in old else []
    return wrong, marks


def packed(tiles, name):
    """A tile's packed files in a map, as one hash."""
    some = sorted(p for p in tiles.glob(f"{name}.*") if p.suffix == ".glb")
    return hashlib.sha256(b"".join(p.name.encode() + hashlib.sha256(p.read_bytes()).digest() for p in some)).hexdigest()


def build(work, out, squares, folders):
    env = dict(os.environ, BAY_LANDMARKS=os.pathsep.join(map(str, folders)), PYTHONDONTWRITEBYTECODE="1")
    out.mkdir(parents=True, exist_ok=True)
    todo = {}
    for area, i, j in squares:
        if not (out / f"{area}-{i}-{j}.json").exists():
            todo.setdefault(area, []).append(f"{i},{j}")
    parts = [(area, some[k::2]) for area, some in todo.items() for k in range(2) if some[k::2]]
    return [subprocess.Popen([sys.executable, HERE.parent / "build.py", work / "data", work / "scans", out, area, *some], env=env,
                             stdout=(out / f"{area}-{some[0]}.log").open("w"), stderr=subprocess.STDOUT) for area, some in parts]


def corners(path):
    """A built tile's triangles in real metres on the map, without the trees, which are placed many times."""
    b = path.read_bytes()
    long = struct.unpack("<I", b[12:16])[0]
    head, body = json.loads(b[20:20 + long]), b[28 + long:]
    out = []

    def read(n, kind, width):
        a = head["accessors"][n]
        return np.frombuffer(body, kind, a["count"] * width, head["bufferViews"][a["bufferView"]]["byteOffset"]).reshape(-1, width)
    used = [n["mesh"] for n in head["nodes"] if "mesh" in n]
    for n in head["nodes"]:
        if "mesh" not in n or used.count(n["mesh"]) > 1:
            continue
        for p in head["meshes"][n["mesh"]]["primitives"]:
            v = read(p["attributes"]["POSITION"], "<f4", 3) + np.array(n.get("translation", (0, 0, 0)))
            out.append(v[read(p["indices"], "<u4", 1).ravel()].reshape(-1, 3, 3))
    return np.concatenate(out) * f.SCALE


def elsewhere(old, new, name, marks):
    """Triangles that changed away from every submission's site, and where most of them are."""
    import shapely as sh
    i, j = map(int, re.fullmatch(r"[a-z]+-(-?\d+)-(-?\d+)", name).groups())
    at = np.array([(i + .5) * f.SIDE * f.SCALE, (j + .5) * f.SIDE * f.SCALE])
    sites = sh.union_all([m.site.buffer(6) for m in marks])

    def keys(path):
        t = corners(path)
        middle = t.mean(1)
        x, y = middle[:, 0] + at[0], at[1] - middle[:, 2]
        away = ~sh.contains_xy(sites, x, y)
        return {tuple(k): (a, b) for k, a, b in zip(np.round(t[away].reshape(-1, 9), 1).tolist(), x[away], y[away])}
    a, b = keys(old / f"{name}.near.glb"), keys(new / f"{name}.near.glb")
    odd = [v for k, v in a.items() if k not in b] + [v for k, v in b.items() if k not in a]
    return len(odd), [round(float(v), 5) for v in f.degrees(*np.median(odd, 0))] if odd else None


def same(name, folder, scratch):
    """Whether a tile built from main is the one in the repository."""
    import make
    made = scratch / f"{name}.packed.glb"
    subprocess.run([*make.PACK, "14", "-i", folder / f"{name}.near.glb", "-o", made], check=True, stdout=subprocess.DEVNULL)
    there = TILES / f"{name}.near.glb"
    return there.exists() and there.read_bytes() == made.read_bytes()


def views(mark, foot):
    """Front, back, from above at a rider's distance, and at night."""
    a, b, c, d = mark.site.bounds
    wide = max(math.hypot(c - a, d - b) * .7, 14) / f.SCALE
    at = f"x={(a + c) / 2 / f.SCALE:.6f}&z={-(b + d) / 2 / f.SCALE:.6f}&y={foot + wide * .3:.6f}&w={W}&h={H}"
    front = -mark.turn % 360
    return [f"{at}&zoom={1 / wide:.1f}&look={(front + 25) % 360:.1f}&tilt=22", f"{at}&zoom={1 / wide:.1f}&look={(front + 205) % 360:.1f}&tilt=30",
            f"{at}&zoom={.3 / wide:.1f}&look={(front + 335) % 360:.1f}&tilt=38", f"{at}&zoom={1 / wide:.1f}&look={(front + 25) % 360:.1f}&tilt=22&light=night"]


def test(queue, work, out, *names):
    queue, work, out = (Path(p).resolve() for p in (queue, work, out))
    out.mkdir(parents=True, exist_ok=True)
    if not names and (out / "report.json").exists():
        # The same group again, with what was returned and submitted since.
        was = json.loads((out / "report.json").read_text())
        names = [n for n in (*was["names"], *was["returned"]) if job.read(queue / n)["state"] in ("submitted", "accepted")]
    names = names or [p.parent.name for p in sorted(queue.glob("*/job.json")) if json.loads(p.read_text())["state"] == "submitted"]
    if not names:
        sys.exit("nothing is submitted")
    start = time.time()
    wrong, marks = rules(work, queue, names)
    for name, bad in wrong.items():
        send(queue, name, "group.py", None, "; ".join(bad))
    if not marks:
        # Nothing of an earlier run may be packed for this one.
        for made in ("tiles", "drawings"):
            shutil.rmtree(out / made, ignore_errors=True)
        (out / "report.json").write_text(json.dumps(dict(names=[], returned=wrong, tiles={}), indent=1) + "\n")
        return
    where = {n: [(a, i, j) for a, i, j in job.squares(m.site)] for n, m in marks.items()}
    # Two areas may each have a tile at one place.
    known = {p.name.removesuffix(".near.glb") for p in TILES.glob("*.near.glb")}
    squares = sorted({(a, i, j) for some in where.values() for _, i, j in some for a in f.AREAS if f"{a}-{i}-{j}" in known})
    beside = {(a, i + p, j + q) for a, i, j in squares for p in (-1, 0, 1) for q in (-1, 0, 1) if f"{a}-{i + p}-{j + q}" in known}
    job.scans(work, sorted(beside))
    main = subprocess.run(["git", "-C", HERE, "rev-parse", "--short=12", "HEAD:./.."], capture_output=True, text=True).stdout.strip() or "main"
    old, new = work / "baseline" / main, out / "tiles"
    shutil.rmtree(new, ignore_errors=True)
    # The build takes the drawings that were checked and nothing else from their folders.
    checked = out / "drawings"
    shutil.rmtree(checked, ignore_errors=True)
    checked.mkdir()
    for n in marks:
        shutil.copy(queue / n / f"{n}.py", checked)
        if job.sha(checked / f"{n}.py") != job.read(queue / n)["drawing"]:
            sys.exit(f"{n} changed while it was tested")
    running = build(work, old, squares, []) + build(work, new, squares, [checked])
    if any([p.wait() for p in running]):  # all of them, so that none still writes when this ends
        sys.exit(f"a build failed: see the .log files in {old} and {new}")
    tiles = [f"{a}-{i}-{j}" for a, i, j in squares]
    report = dict(names=list(marks), returned=wrong, tiles={})
    with ThreadPoolExecutor(4) as pool:
        for t, ok, (count, spot) in zip(tiles, pool.map(lambda t: same(t, old, out), tiles), pool.map(lambda t: elsewhere(old, new, t, marks.values()), tiles)):
            report["tiles"][t] = dict(packed=packed(TILES, t), baseline_is_the_repositorys=ok, changed_elsewhere=count, mostly_at=spot)
    jobs = []
    for name, mark in marks.items():
        _, height = job.ground(work, where[name][0][0])
        foot = float(height(np.array([mark.x]), np.array([mark.y]))[0])
        for when, folder in (("before", old), ("after", new)):
            mine, stand = serve.stand(folder, tiles)
            jobs += [dict(query=q + mine, out=str(out / f"{name}-{when}-{k}.png"), tiles=stand) for k, q in enumerate(views(mark, foot))]
    serve.shoot(jobs, out)
    for name in marks:
        sheet = Image.new("RGB", (4 * W, 2 * H), "white")
        for r, when in enumerate(("before", "after")):
            for k in range(4):
                p = out / f"{name}-{when}-{k}.png"
                sheet.paste(Image.open(p).convert("RGB"), (k * W, r * H))
                job.say(sheet, k * W, f"{when}, " + ("the front", "the back", "farther away", "at night")[k], r * H)
                p.unlink()
        sheet.save(out / f"{name}.jpg", quality=88)
        # Photos may have stayed on the machine of whoever filmed them.
        (out / f"{name}-photo.jpg").unlink(missing_ok=True)
        if (first := queue / name / "photos" / "01.jpg").exists():
            shutil.copy(first, out / f"{name}-photo.jpg")
    report["seconds"] = round(time.time() - start)
    (out / "report.json").write_text(json.dumps(report, indent=1) + "\n")
    print(json.dumps(report, indent=1))


def back(queue, name, by, picture, *why):
    send(Path(queue), name, by.removeprefix("by="), picture, " ".join(why))


def accept(queue, name, by):
    told = job.read(Path(queue) / name)
    if told["state"] != "submitted":
        sys.exit(f"{name} is {told['state']}")
    job.note(told, "accepted", by.removeprefix("by="), "accepted")
    job.write(Path(queue) / name, told)
    print(name, "accepted")


def collect(queue, repository, out):
    """The drawings and spots of the group that `test` left in `out`, all accepted. Photos stay."""
    group = json.loads((Path(out) / "report.json").read_text())["names"]
    if waiting := [n for n in group if job.read(Path(queue) / n)["state"] != "accepted"]:
        sys.exit(f"not accepted: {', '.join(waiting)}")
    bay = Path(repository) / "web/brand/bay/spots.json"
    lines = bay.read_text().rstrip().removesuffix("}").rstrip().removesuffix("]").rstrip().split("\n")
    tested = {n: Path(out) / "drawings" / f"{n}.py" for n in group}
    if other := [n for n in group if not job.sha(Path(queue) / n / f"{n}.py") == job.read(Path(queue) / n)["drawing"] == job.sha(tested[n])]:
        sys.exit(f"changed after the group was tested: {', '.join(other)}")
    for name in group:
        told = job.read(Path(queue) / name)
        shutil.copy(tested[name], Path(repository) / "docs/design/studies/bay/tiles/landmarks" / f"{name}.py")
        line = "    " + json.dumps(told["spot"], ensure_ascii=False)
        kept = [x for x in lines if f'"landmark": "{name}"' not in x]
        lines = [*kept[:-1], kept[-1].rstrip(",") + ",", line]
        print(name)
    bay.write_text("\n".join(lines) + "\n  ]\n}\n")
    json.loads(bay.read_text())


def pack(out, repository, facts):
    """The models of the group's tiles, the pieces of the hand-made map that they cover, and the revision."""
    import blocks, make
    out, facts, bay = Path(out), Path(facts), Path(repository).resolve() / "web/brand/bay"
    tiles, report = bay / "tiles", json.loads((out / "report.json").read_text())
    if not report["names"]:
        sys.exit("the report has no building to pack")
    if other := [t for t, told in report["tiles"].items() if told.get("packed", packed(tiles, t)) != packed(tiles, t)]:
        sys.exit(f"the map's {', '.join(other)} changed since the group was tested: test it again there")
    if missing := {p.name.removesuffix(".near.glb") for p in tiles.glob("*.near.glb")} - {p.stem for p in facts.glob("*.json")}:
        sys.exit(f"FACTS lacks {len(missing)} tiles, which would leave the map: {sorted(missing)[:3]}")
    # The view from farthest out draws four by four tiles as one block, so a block needs the plain models of its unchanged tiles too.
    blocks_of = lambda table: [(b, [table["tiles"][n]["name"] for n in b["tiles"]]) for b in table["blocks"] if any(table["tiles"][n]["name"] in report["tiles"] for n in b["tiles"])]
    masses = {n for _, some in blocks_of(json.loads((tiles / "tiles.json").read_text())) for n in some}
    if missing := sorted(n for n in masses if not (out / "tiles" / f"{n}.mass.glb" if n in report["tiles"] else facts / f"{n}.mass.glb").exists()):
        sys.exit(f"the blocks need the .mass.glb of {len(missing)} more tiles in FACTS, which build.py writes: {' '.join(missing)}")
    # Everything is made in a copy, so that a pack that fails leaves the map and FACTS as they were.
    with tempfile.TemporaryDirectory(dir=out) as tmp:
        made, known = Path(tmp) / "tiles", Path(tmp) / "facts"
        shutil.copytree(tiles, made)
        known.mkdir()
        for p in facts.iterdir():
            (known / p.name).symlink_to(p.resolve())
        numbers = re.sub(r'("revision": )(\d+)', lambda m: m[1] + str(int(m[2]) + 1), (bay / "tables.json").read_text(), count=1)
        (Path(tmp) / "tables.json").write_text(numbers)  # split.py writes it into the tiles' list
        shutil.copy(bay / "bay.glb", tmp)
        close, new = json.loads((made / "close.json").read_text()), []
        for t in report["tiles"]:
            for kind in ("json", "mass.glb"):
                new.append(f"{t}.{kind}")
                (known / new[-1]).unlink(missing_ok=True)
                shutil.copy(out / "tiles" / new[-1], known)
            for part in ("near", "far", *(f"close{q}" for q in range(4))):
                model = out / "tiles" / f"{t}.{part}.glb"
                if model.exists():
                    if named := make.pack(model, made):
                        close[named[0]] = named[1]
                elif part in ("near", "far"):
                    sys.exit(f"{model} is missing")
                else:  # a quarter with nothing left in it
                    close.pop(f"{t}.{part}", None)
                    for old in made.glob(f"{t}.{part}.*.glb"):
                        old.unlink()
        (made / "close.json").write_text("{\n" + ",\n".join(f'"{k}": "{close[k]}"' for k in sorted(close)) + "\n}\n")
        subprocess.run([sys.executable, HERE.parent / "split.py", Path(tmp) / "bay.glb", known, made], check=True)
        table = json.loads((made / "tiles.json").read_text())
        for b, some in blocks_of(table):
            blocks.merge(b["name"], [(known / f"{n}.mass.glb", table["tiles"][k]["at"]) for k, n in zip(b["tiles"], some)], b["at"], out, made)
        have = lambda folder: {p.relative_to(folder) for p in folder.rglob("*") if p.is_file()}
        for p in have(tiles) - have(made):
            (tiles / p).unlink()
        for p in sorted(have(made)):
            if not (tiles / p).exists() or not filecmp.cmp(made / p, tiles / p, shallow=False):
                (tiles / p).parent.mkdir(parents=True, exist_ok=True)
                shutil.copy(made / p, tiles / p)
        for name in new:
            shutil.copy(known / name, facts)
        (bay / "tables.json").write_text(numbers)


if __name__ == "__main__":
    if len(sys.argv) < 3 or sys.argv[1] not in ("test", "back", "accept", "collect", "pack"):
        sys.exit(__doc__)
    dict(test=test, back=back, accept=accept, collect=collect, pack=pack)[sys.argv[1]](*sys.argv[2:])
