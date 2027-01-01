"""Which building is next: what a drive passes, how much each job matters, who has it, and when to stop.

plan.py drive QUEUE WORK AREA FILE [FILE ...]      the buildings a drive sees that nobody has drawn, most important first
plan.py rank QUEUE NAME NUMBER                     put a job where you want it: 100 goes before everything that is scored
plan.py run QUEUE tokens=NUMBER                    start a run that hands out jobs until about that many tokens are spent
plan.py next QUEUE by=WORDS                        take the most important free job, and print its name
plan.py free QUEUE NAME                            give a job back

A job is free when it is `open` or `returned` and nobody has taken it in the last hours. Any number of agents may ask at once:
a lock lets one at a time count and take. README.md beside this file says how the score comes about."""
import ast, contextlib, fcntl, json, sys, time
from pathlib import Path
import numpy as np, shapely as sh

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE.parent), str(HERE)]
import frame as f

SCORES = {"main": 90, "register": 85, "public": 75, "simple": 40, "template": 10}
OTHER = 50       # a job whose building levels.py doesn't know
LEASE = 2 * 3600  # seconds after which a claim counts as forgotten
TYPICAL = 240_000  # tokens that a job takes with its returns, for those under way, until the queue has its own numbers
FAIR = 3         # moments with a clear view that a building needs to be worth a job


def score(level, why):
    if level != "drawn":
        return SCORES[level]
    return SCORES["main" if why.startswith("on ") and "register" not in why else "register" if "register" in why else "public"]


def known(work, area):
    path = Path(work) / "data" / f"levels-{area}.json"
    if not path.exists():
        import levels
        levels.main(work, area)
    return json.loads(path.read_text())


def importance(work, area, lon, lat):
    """The score of the building at a place, by levels.py."""
    path = Path(work) / "data" / f"levels-{area}.json"
    if not path.exists():
        return OTHER
    some = known(work, area)
    away = np.hypot(*(np.array(f.table(*np.array([b["at"] for b in some]).T)) - np.array(f.table(lon, lat))[:, None]))
    b = some[int(away.argmin())]
    return score(b["level"], b["why"]) if away.min() < 15 else OTHER


def jobs(queue):
    return {p.parent.name: json.loads(p.read_text()) for p in sorted(Path(queue).glob("*/job.json"))}


def rank_of(told):
    return told.get("priority", OTHER)


@contextlib.contextmanager
def alone(queue):
    """One process at a time counts, takes and gives back jobs."""
    with open(queue / "lock", "w") as held:
        fcntl.flock(held, fcntl.LOCK_EX)
        yield


def claimed(folder):
    """Who has a job, or None. A claim left behind counts as none, and the next one who takes the job writes over it."""
    path = folder / "claim"
    try:
        if time.time() - path.stat().st_mtime < LEASE:
            return path.read_text() or "somebody"
    except FileNotFoundError:
        pass
    return None


def spent(queue, since):
    """The tokens since then. A drawing handed in without a count takes what a job usually does."""
    told = jobs(queue)
    return sum(usual(told) if t["tokens"] is None else t["tokens"] for v in told.values() for t in v.get("spent", []) if t["at"] >= since)


def usual(told):
    """What a job takes, from those with a count, returns included."""
    some = [sum(t["tokens"] for t in v["spent"]) for v in told.values() if v.get("spent") and all(t["tokens"] is not None for t in v["spent"])]
    return round(sum(some) / len(some)) if len(some) > 3 else TYPICAL


def run(queue, *facts):
    limit = int(dict(a.split("=", 1) for a in facts)["tokens"])
    (queue / "run.json").write_text(json.dumps(dict(tokens=limit, since=time.time())) + "\n")
    print(f"this run stops handing out jobs near {limit:,} tokens")


def take(queue, *facts):
    by = dict(a.split("=", 1) for a in facts).get("by")
    if not by:
        sys.exit("say who takes it: by=the model's name")
    with alone(queue):
        hand(queue, by)


def hand(queue, by):
    told = jobs(queue)
    if (queue / "run.json").exists():
        limit = json.loads((queue / "run.json").read_text())
        used, busy = spent(queue, limit["since"]), sum(claimed(queue / n) is not None for n in told)
        if used + (busy + 1) * usual(told) > limit["tokens"]:
            sys.exit(f"this run is done: {used:,} tokens spent, {busy} jobs under way, of {limit['tokens']:,}")
    for name in sorted(told, key=lambda n: (-rank_of(told[n]), n)):
        if told[name]["state"] in ("open", "returned") and told[name]["photos"] and not claimed(queue / name):
            (queue / name / "claim").write_text(by)
            print(name)
            return
    sys.exit("no job is free")


def free(queue, name):
    with alone(queue):
        (queue / name / "claim").unlink(missing_ok=True)


def rank(queue, name, number):
    import job
    with alone(queue):
        told = job.read(queue / name)
        told["priority"] = float(number)
        job.write(queue / name, told)


def drawn():
    """Where the map has a drawing already."""
    for p in (HERE.parent / "landmarks").glob("*.py"):
        for n in ast.parse(p.read_text()).body:
            if isinstance(n, ast.Assign) and getattr(n.targets[0], "id", "") == "PLACE":
                yield f.table(*ast.literal_eval(n.value))


def drive(queue, work, area, *files):
    import footage
    told = json.loads((Path(work) / "data" / f"facts-{area}.json").read_text())["buildings"]
    shapes = np.array([sh.Polygon(np.column_stack(f.table(*np.array(b["rings"][0]).T))) if len(b["rings"][0]) > 3 else sh.Polygon() for b in told])
    levels = {b["way"]: b for b in known(work, area) if b["way"] and b["level"] != "template"}
    done = [sh.Point(p) for p in [*drawn(), *(f.table(*t["place"]) for t in jobs(queue).values())]]
    tree, rows = sh.STRtree(shapes), []
    drives = [footage.track(p) for p in files]
    for k, b in enumerate(told):
        site, here = shapes[k], levels.get(b["way"])
        if not here or any(site.distance(p) < 4 for p in done):
            continue
        others = shapes[[j for j in tree.query(site.buffer(footage.FAR), "intersects") if j != k]]
        views = [(d, *footage.seen(d, site, list(others))) for d in drives]
        sides = {round(float(a) / 25) for _, ok, _, look in views for a in look[ok]}
        if sum(int(ok.sum()) for _, ok, _, _ in views) >= FAIR:
            rows.append((score(here["level"], here["why"]), len(sides), here))
    for s, sides, b in sorted(rows, key=lambda r: (-r[0], -r[1])):
        print(f"{s:3}  {sides:2} views  {b['at'][0]:.6f} {b['at'][1]:.6f}  {b['name'] or 'way ' + str(b['way'])}, {b['why']}")
    print(len(rows), "buildings to open jobs for")


if __name__ == "__main__":
    if len(sys.argv) < 3 or sys.argv[1] not in ("drive", "rank", "run", "next", "free"):
        sys.exit(__doc__)
    dict(drive=drive, rank=rank, run=run, next=take, free=free)[sys.argv[1]](Path(sys.argv[2]).resolve(), *sys.argv[3:])
