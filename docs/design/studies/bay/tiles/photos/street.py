"""Street photos that anyone may look up, sorted to buildings and corners of the map.

street.py find OUT west,south,east,north                  every blurred photo that KartaView has in a box, with its way of travel
street.py mapillary OUT west,south,east,north 2026-08-01   every photo that Mapillary has in a box since a day, with the way it looks
street.py corners OUT WORK AREA [SEQUENCE=upside]          signals and stop signs that a small detector sees at crossings
street.py homes OUT WORK AREA SEQUENCE=TURN [fov=66]       sheets of photos with each building's number over it, for a reader
street.py beside OUT WORK AREA SEQUENCE=TURN PHOTO ...     photos beside the map from the same spots, in beside.jpg

OUT is a scratch folder outside the repository. SEQUENCE is one drive's number, as `find` lists them, or `all`. `upside` turns a drive
whose camera hung upside down. TURN is how many degrees clockwise from the way of travel the camera looked; it is 0 for Mapillary, which says where each photo looks. Mapillary needs a client token in MAPILLARY_TOKEN.
What `corners` and `homes` write are candidates: README.md says what a reader has to check."""
import base64, json, math, os, subprocess, sys
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from multiprocessing import get_context
from pathlib import Path
import cv2, numpy as np, shapely as sh
from PIL import Image, ImageDraw

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE.parent), str(HERE.parent / "review"), str(HERE)]
import frame as f

SERVICE = "https://api.kartaview.org/2.0/photo/"
PAGE = 150                        # the most the service gives at once
FOV = 66                          # degrees a phone's camera sees across
STOP, LAMP = .75, 1.              # metres: how wide a stop sign and how tall a signal's lamps are
KINDS = {9: "signal", 11: "stop"}  # what the detector calls them
DRIVE = {"motorway", "trunk", "primary", "secondary", "tertiary", "residential", "unclassified", "living_street"}
WIDE = 900
MAPILLARY = "https://graph.mapillary.com/"


def mapillary(query):
    told = f'header = "Authorization: OAuth {os.environ["MAPILLARY_TOKEN"]}"\n'
    r = subprocess.run(["curl", "-sf", "-m", "60", "--retry", "2", "-K", "-", MAPILLARY + query], input=told, capture_output=True, text=True)
    if r.returncode:
        print(f"no answer for {query}", file=sys.stderr)
    return json.loads(r.stdout) if not r.returncode else {}


def survey(out, box, since):
    """Mapillary works out which way each photo looks, and its lens, from the photos themselves. Those without that are left out.
    It also moves each photo, but the camera's own GPS was nearer the street on the drives tried (README.md), so that is kept."""
    west, south, east, north = map(float, box.split(","))
    step, most = .004, 2000
    spots = [(lo, la, min(lo + step, east), min(la + step, north)) for lo in np.arange(west, east, step) for la in np.arange(south, north, step)]

    def some(b):
        told = mapillary(f"images?fields=id,captured_at,is_pano,computed_compass_angle,computed_geometry,geometry,sequence,camera_parameters"
                         f"&start_captured_at={since}T00:00:00Z&limit={most}&bbox=" + ",".join(f"{v:.6f}" for v in b)).get("data", [])
        if len(told) < most:
            return told
        x, y = (b[0] + b[2]) / 2, (b[1] + b[3]) / 2
        return [p for q in ((b[0], b[1], x, y), (x, b[1], b[2], y), (b[0], y, x, b[3]), (x, y, b[2], b[3])) for p in some(q)]
    photos = {}
    with ThreadPoolExecutor(6) as pool:
        for p in (p for found in pool.map(some, spots) for p in found):
            lens = p.get("camera_parameters") or []
            if not p.get("is_pano") and len(lens) == 3 and p.get("geometry") and p.get("computed_compass_angle") is not None:
                photos[p["id"]] = dict(at=p["geometry"]["coordinates"], way=round(p["computed_compass_angle"], 1), drive=p["sequence"], lens=lens,
                                       taken=datetime.fromtimestamp(p["captured_at"] / 1000, timezone.utc).strftime("%Y-%m-%d"),
                                       fov=round(2 * math.degrees(math.atan(.5 / lens[0])), 1))
    save(out, photos)


def save(out, photos):
    Path(out).mkdir(parents=True, exist_ok=True)
    (Path(out) / "photos.json").write_text(json.dumps(photos))
    for (drive, day), n in sorted(Counter((p["drive"], p["taken"]) for p in photos.values()).items(), key=lambda v: -v[1]):
        print(f"{n:5} photos  drive {drive}  {day}")


def straight(path, lens):
    """The photo as a lens without a bend would take it."""
    im = cv2.imread(str(path))
    if im is None:
        path.unlink()
        return
    h, w = im.shape[:2]
    k = np.array([[lens[0] * max(w, h), 0, w / 2], [0, lens[0] * max(w, h), h / 2], [0, 0, 1]])
    cv2.imwrite(str(path), cv2.undistort(im, k, np.array([lens[1], lens[2], 0, 0])), [cv2.IMWRITE_JPEG_QUALITY, 92])


def ask(**q):
    out = []
    for page in range(1, 60):
        url = SERVICE + "?" + "&".join(f"{k}={v}" for k, v in dict(q, itemsPerPage=PAGE, page=page).items())
        r = subprocess.run(["curl", "-sf", "-m", "50", "--retry", "2", url], capture_output=True, text=True)
        if r.returncode:
            print(f"no answer for {q}, page {page}", file=sys.stderr)
            break
        told = json.loads(r.stdout)["result"]
        out += told["data"]
        if not told.get("hasMoreData"):
            break
    return out


def find(out, box):
    """A search near a point gives one photo a drive, so the drives are asked for afterwards, whole."""
    west, south, east, north = map(float, box.split(","))
    spots = [(la, lo) for la in np.arange(south, north, .0029) for lo in np.arange(west, east, .0036)]
    with ThreadPoolExecutor(6) as pool:
        drives = {p["sequenceId"] for some in pool.map(lambda s: ask(lat=round(s[0], 5), lng=round(s[1], 5), radius=240), spots) for p in some}
        found = [p for some in pool.map(lambda s: ask(sequenceId=s), sorted(drives)) for p in some]
    photos = {}
    by = defaultdict(list)
    for p in found:
        # Only photos whose faces and plates the service has blurred.
        if p.get("autoImgProcessingResult") == "BLURRED" and p.get("projection") == "PLANE":
            by[p["sequenceId"]].append(p)
    for drive, some in by.items():
        some.sort(key=lambda p: int(p["sequenceIndex"]))
        xy = np.array([f.table(float(p["lng"]), float(p["lat"])) for p in some]).reshape(-1, 2)
        for i, p in enumerate(some):
            a, b = xy[max(0, i - 1)], xy[min(len(some) - 1, i + 1)]
            lon, lat = float(p["lng"]), float(p["lat"])
            # A car that hardly moved doesn't tell its way.
            if math.dist(a, b) > 3 and west < lon < east and south < lat < north:
                photos[p["id"]] = dict(at=[lon, lat], way=round(math.degrees(math.atan2(b[0] - a[0], b[1] - a[1])) % 360), drive=drive,
                                       taken=(p["shotDate"] or p["dateAdded"])[:10], url=p["fileurlProc"])
    save(out, photos)


def fetch(out, name, p, size="lth"):
    """`lth` is 1280 across, `proc` the whole photo. The files' own hosts don't answer, the service's cache does."""
    path = Path(out) / size / f"{name}.jpg"
    if not path.exists():
        path.parent.mkdir(exist_ok=True)
        if "lens" in p:
            thumb = "thumb_1024_url" if size == "lth" else "thumb_2048_url"
            if url := mapillary(f"{name}?fields={thumb}").get(thumb):
                subprocess.run(["curl", "-sf", "-m", "50", "--retry", "2", "-o", path, url])
            if path.exists():
                straight(path, p["lens"])
            return path if path.exists() else None
        code = base64.b64encode(p["url"].replace("/proc/", f"/{size}/").encode()).decode().rstrip("=")
        part = path.with_suffix(".part")
        got = subprocess.run(["curl", "-sf", "-m", "50", "--retry", "2", "-o", part, f"https://cdn.kartaview.org/pr:sharp/{code}"])
        if got.returncode == 0 and part.exists() and part.read_bytes()[-2:] == b"\xff\xd9":  # a whole JPEG
            part.replace(path)
        part.unlink(missing_ok=True)
    return path if path.exists() else None


def crossings(work, area):
    """Where three or more arms of streets meet, with those closer than 18 m as one: its middle, names and the arms' directions."""
    meet = defaultdict(list)
    for w in json.loads((Path(work) / "data" / f"osm-{area}.json").read_text())["elements"]:
        if w["tags"].get("highway", "").removesuffix("_link") in DRIVE and w.get("geometry"):
            g = [(p["lon"], p["lat"]) for p in w["geometry"]]
            for i, p in enumerate(g):
                meet[p] += [(g[j], w["tags"].get("name", "")) for j in (i - 1, i + 1) if 0 <= j < len(g)]
    some = [(np.array(f.table(*p)), arms) for p, arms in meet.items() if len(arms) > 2]
    xy, left, out = np.array([p for p, _ in some]), set(range(len(some))), []
    for i in range(len(some)):
        if i not in left:
            continue
        group = [k for k in sorted(left) if np.hypot(*(xy[k] - xy[i])) < 18]
        left -= set(group)
        c = xy[group].mean(0)
        ends = [(np.array(f.table(*q)), n) for k in group for q, n in some[k][1]]
        arms = {round(math.degrees(math.atan2(*(q - c))) % 360) for q, _ in ends if min(np.hypot(*(xy[k] - q)) for k in group) > 1}
        out.append(dict(at=[round(float(v), 6) for v in f.degrees(*c)], xy=c, names=sorted({n for _, n in ends if n}), arms=sorted(arms)))
    return out


NET = None


def signs(job):
    """What the detector sees in three overlapping parts of a photo: kind and box."""
    global NET
    name, path, upside = job
    if NET is None:
        import footage
        cv2.setNumThreads(1)
        NET = footage.Blur()
    im = cv2.imread(str(path)) if path else None
    if im is None:
        return name, None, []
    if upside:
        im = cv2.rotate(im, cv2.ROTATE_180)
    h, w = im.shape[:2]
    found = []
    for x in (0, w // 4, w // 2):
        boxes, kinds = NET.see(im[:int(h * .85), x:x + w // 2], .3, KINDS)
        found += [(KINDS[k], *(b + np.array([x, 0, x, 0])).tolist()) for b, k in zip(boxes, kinds)]
    return name, (w, h), found


def corners(out, work, area, *drives):
    out = Path(out)
    photos, marks = json.loads((out / "photos.json").read_text()), crossings(work, area)
    turned = dict(d.split("=", 1) if "=" in d else (d, "") for d in drives)
    upside = lambda p: turned.get(p["drive"], turned.get("all")) == "upside"
    at = np.array([m["xy"] for m in marks])
    near = {}
    for name, p in photos.items():
        if turned and not {p["drive"], "all"} & set(turned):
            continue
        d = at - np.array(f.table(*p["at"]))
        r, off = np.hypot(*d.T), abs((np.degrees(np.arctan2(*d.T)) - p["way"] + 180) % 360 - 180)
        if len(some := np.flatnonzero((r > 6) & (r < 60) & (off < 25))):
            near[name] = some
    with ThreadPoolExecutor(8) as pool:
        paths = dict(zip(near, pool.map(lambda n: fetch(out, n, photos[n]), near)))
    # OpenCV has threads by now, and a forked copy of this process would wait for them for ever.
    with get_context("spawn").Pool(min(4, os.cpu_count())) as pool:
        told = pool.map(signs, [(n, paths[n], upside(photos[n])) for n in near], chunksize=4)
    seen = defaultdict(list)
    for name, size, found in told:
        if not size:
            continue
        p = photos[name]
        long = size[0] / 2 / math.tan(math.radians(p.get("fov", FOV) / 2))
        x = np.array(f.table(*p["at"]))
        for kind, a, b, c, d in found:
            away = STOP * long / (c - a) if kind == "stop" else LAMP * long / (d - b)
            if away > 60 or kind == "stop" and not .75 < (c - a) / (d - b) < 1.35:
                continue
            look = math.radians(p["way"] + math.degrees(math.atan2((a + c) / 2 - size[0] / 2, long)))
            r = np.hypot(*(at - x - away * np.array([math.sin(look), math.cos(look)])).T)
            if r.min() < 25:
                seen[int(r.argmin())].append(dict(kind=kind, photo=name, box=[round(v) for v in (a, b, c, d)], away=round(away), way=p["way"], taken=p["taken"]))
    rows, cells = [], []
    for m, some in sorted(seen.items(), key=lambda v: marks[v[0]]["names"]):
        for kind in KINDS.values():
            if mine := [s for s in some if s["kind"] == kind]:
                best = max(mine, key=lambda s: s["box"][3] - s["box"][1])
                rows.append(dict(at=marks[m]["at"], names=marks[m]["names"], arms=marks[m]["arms"], kind=kind, photos=len({s["photo"] for s in mine}), best=best))
                im = Image.open(paths[best["photo"]]).convert("RGB")
                if upside(photos[best["photo"]]):
                    im = im.rotate(180)
                ImageDraw.Draw(im).rectangle(best["box"], outline="#ff00ff", width=4)
                cells.append((im, f"{len(rows) - 1}: {kind}, {' & '.join(marks[m]['names'])[:46]}, {best['away']} m"))
    (out / "corners.json").write_text(json.dumps(rows, indent=1))
    print(len(near), "photos toward a crossing,", len(rows), "candidates in corners.json,", sheets(out, "corners", cells, 640, 3, 12), "sheets")


def sheets(out, name, cells, wide, across, each):
    for old in out.glob(f"{name}-*.jpg"):
        old.unlink()
    for n in range(0, len(cells), each):
        some = [(im.resize((wide, im.height * wide // im.width)), said) for im, said in cells[n:n + each]]
        tall = max(im.height for im, _ in some)
        sheet = Image.new("RGB", (wide * across, tall * -(-len(some) // across)))
        for k, (im, said) in enumerate(some):
            ImageDraw.Draw(im).text((6, im.height - 26), said, fill="yellow", stroke_width=2, stroke_fill="black", font_size=18)
            sheet.paste(im, (k % across * wide, k // across * tall))
        sheet.save(out / f"{name}-{n // each}.jpg", quality=85)
    return -(-len(cells) // each)


def homes(out, work, area, *rest):
    out = Path(out)
    facts = dict(a.split("=", 1) for a in rest)
    wide = facts.pop("fov", None)
    (drive, turn), = facts.items()
    photos = {n: p for n, p in json.loads((out / "photos.json").read_text()).items() if drive in (p["drive"], "all")}
    told = [b for b in json.loads((Path(work) / "data" / f"facts-{area}.json").read_text())["buildings"] if len(b["rings"][0]) > 3]
    shapes = np.array([sh.Polygon(np.column_stack(f.table(*np.array(b["rings"][0]).T))) for b in told])
    kind = {b["way"]: b["level"] for b in json.loads((Path(work) / "data" / f"levels-{area}.json").read_text())}
    tree, cells, seen = sh.STRtree(shapes), [], set()
    for name, p in photos.items():
        fov = float(wide or p.get("fov", FOV))
        long = WIDE / 2 / math.tan(math.radians(fov / 2))
        x, bars = np.array(f.table(*p["at"])), defaultdict(list)
        near = tree.query(sh.Point(x).buffer(45), "intersects")
        for a in np.arange(-fov / 2, fov / 2, .5):
            r = math.radians(p["way"] + float(turn) + a)
            ray = sh.LineString([x, x + 45 * np.array([math.sin(r), math.cos(r)])])
            hit = [(sh.Point(x).distance(sh.intersection(ray, shapes[j])), j) for j in near if ray.intersects(shapes[j])]
            if hit:
                bars[min(hit)[1]].append(a)
        mine = {j for j, v in bars.items() if len(v) > 12 and kind.get(told[j]["way"]) == "template"}
        if len(mine - seen) < 2 or not (path := fetch(out, name, p, "proc")):
            continue
        seen |= mine
        im = Image.open(path).convert("RGB")
        im = im.resize((WIDE, im.height * WIDE // im.width))
        pen = ImageDraw.Draw(im)
        for n, (j, v) in enumerate(sorted(bars.items(), key=lambda b: b[1][0])):
            a, b = (WIDE / 2 + long * math.tan(math.radians(k)) for k in (v[0], v[-1]))
            color = ("#ffff00", "#00ffff", "#ff66ff")[n % 3]
            if b - a > 40:
                pen.rectangle((a + 2, 4, b - 2, 24), outline=color, width=3)
                pen.line((a, 24, a, im.height * .6), fill=color)
                pen.text(((a + b) / 2 - 40, 26), str(told[j]["way"]), fill=color, stroke_width=2, stroke_fill="black", font_size=16)
        cells.append((im, p["taken"]))
    print(len(cells), "photos of", len(seen), "ordinary buildings on", sheets(out, "homes", cells, WIDE, 2, 8), "sheets")


def beside(out, work, area, drive, *names):
    import job, serve
    out, work = Path(out).resolve(), Path(work).resolve()
    photos, turn, jobs, rows = json.loads((out / "photos.json").read_text()), float(drive.split("=")[1]), [], []
    for name in names:
        p = photos[name]
        x, y = (float(v) for v in f.table(*p["at"]))
        im = Image.open(fetch(out, name, p)).convert("RGB")
        im = im.resize((WIDE, im.height * WIDE // im.width))
        square = (area, *job.squares(sh.Point(x, y).buffer(1))[0][1:])
        job.scans(work, [square])
        foot = float(job.ground(work, square[0])[1](np.array([x]), np.array([y]))[0])
        jobs.append(dict(out=str(out / f"map-{name}.png"), query=f"x={x / f.SCALE:.7f}&z={-y / f.SCALE:.7f}&y={foot:.7f}&street=1.6&look={(p['way'] + turn) % 360:.1f}&up={0 if 'lens' in p else 3}&fov={p.get('fov', FOV)}"
                                                                 f"&zoom=1500&w={WIDE}&h={im.height}"))
        rows.append(im)
    serve.shoot(jobs, out)
    sheet = Image.new("RGB", (WIDE * 2, sum(im.height for im in rows)))
    top = 0
    for im, told in zip(rows, jobs):
        sheet.paste(im, (0, top))
        sheet.paste(Image.open(told["out"]).convert("RGB"), (WIDE, top))
        top += im.height
    sheet.save(out / "beside.jpg", quality=88)


if __name__ == "__main__":
    if len(sys.argv) < 4 or sys.argv[1] not in ("find", "mapillary", "corners", "homes", "beside"):
        sys.exit(__doc__)
    dict(find=find, mapillary=survey, corners=corners, homes=homes, beside=beside)[sys.argv[1]](*sys.argv[2:])
