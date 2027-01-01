"""Photos of a building out of a drive with a 360 camera, each with the place it was taken from.

footage.py track FILE [FILE ...]                     where and when each file was filmed, and how good its GPS is
footage.py mount FILE [FILE ...] mount=-90            how the camera stood, measured from how the street moves past; mount is a rough guess
footage.py cut QUEUE NAME FILE [FILE ...] key=value  the best views of one job's building, added to the job as photos

FILE is a GoPro MAX or MAX 2 .360 file as it comes from the camera, whose own GPS is read, or any 360 video in `equirect`
with a .gpx beside it. `mount` is how many degrees clockwise the lens on the screen's far side points from straight ahead: 0 when it
looks ahead, -90 when it looks to the left. `lean` is how many degrees the camera is turned about that lens, which is read from the file when it isn't given. `eye` the camera's height over the street in metres (2.2), and `most` how many photos to take (8).

People and vehicles are blurred before a photo is written, by the YOLOX model in BAY_YOLOX. Without it nothing is cut,
unless `blur=no` says that the photos stay with whoever filmed them."""
import json, math, os, re, struct, subprocess, sys, tempfile
from datetime import datetime, timedelta, timezone
from pathlib import Path
from xml.etree import ElementTree
from zoneinfo import ZoneInfo
import cv2, numpy as np, shapely as sh

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE.parent), str(HERE)]
import frame as f

NEAR, FAR = 4, 55       # metres from a building's nearest wall
SLOW = 1.5              # metres a second; below that the GPS doesn't tell the direction
JUMP = 45               # metres a second no car drives: the point is wrong
POOR = 5                # a dilution of precision above this is a poor fix
EDGE = .1               # seconds kept away from a skipped part, more than the time between two frames
LEVELS = 5              # metres that a good fix may be off
TURN = 20               # degrees that two photos of a building are apart
WIDE = 112              # degrees that a flat picture may show before its edges stretch too much
HERE_TIME = ZoneInfo("America/Los_Angeles")
W, H = 1600, 1200


def run(*args):
    return subprocess.run(["ffmpeg", "-v", "error", "-y", *map(str, args)], check=True, capture_output=True).stdout


def probe(path):
    return json.loads(subprocess.run(["ffprobe", "-v", "error", "-show_streams", "-show_format", "-of", "json", path], check=True, capture_output=True).stdout)


# The camera's own data. The format: https://github.com/gopro/gpmf-parser
KINDS = {"b": "b", "B": "B", "s": "h", "S": "H", "l": "i", "L": "I", "f": "f", "d": "d", "j": "q", "J": "Q"}


def items(b):
    """The keys of one level: name, kind, size of one, how many, bytes."""
    at = 0
    while at + 8 <= len(b):
        key, kind, size, count = struct.unpack(">4scBH", b[at:at + 8])
        long = size * count
        if key == b"\0\0\0\0":
            return
        yield key.decode("latin1"), kind.decode("latin1"), size, count, b[at + 8:at + 8 + long]
        at += 8 + (long + 3) // 4 * 4


def numbers(kind, size, count, data, shape=""):
    kinds = shape if kind == "?" else kind * (size // struct.calcsize(KINDS[kind]))
    form = ">" + "".join(KINDS[k] for k in kinds)
    return [struct.unpack_from(form, data, n * size) for n in range(count)]


def streams(payload):
    """What each of the camera's sensors wrote in one payload."""
    for key, _, _, _, device in items(payload):
        if key == "DEVC":
            for key, _, _, _, stream in items(device):
                if key == "STRM":
                    yield {k: (kind, size, count, data) for k, kind, size, count, data in items(stream)}


def fixes(payload):
    """The GPS points of one payload: (latitude, longitude, metres a second, dilution, dimensions of the fix, UTC or None)."""
    out = []
    for told in streams(payload):
        if "GPS9" not in told and "GPS5" not in told:
            continue
        scale = [n for row in numbers(*told["SCAL"]) for n in row]
        if "GPS9" in told:
            shape = told["TYPE"][3].decode("latin1").strip("\0")
            for row in numbers(*told["GPS9"], shape):
                lat, lon, _, speed, _, days, secs, dop, fix = (v / s for v, s in zip(row, scale))
                out.append((lat, lon, speed, dop, fix, datetime(2000, 1, 1, tzinfo=timezone.utc) + timedelta(days=days, seconds=secs)))
        else:
            fix = numbers(*told["GPSF"])[0][0] if "GPSF" in told else 0
            dop = numbers(*told["GPSP"])[0][0] / 100 if "GPSP" in told else 99
            when = datetime.strptime(told["GPSU"][3].decode()[:12], "%y%m%d%H%M%S").replace(tzinfo=timezone.utc) if "GPSU" in told else None
            out += [(row[0] / scale[0], row[1] / scale[1], row[3] / scale[3], dop, fix, when) for row in numbers(*told["GPS5"])]
    return out


def leans(payload):
    """How far the camera is turned about its lens, in degrees, by where its sensor feels down."""
    return [math.degrees(math.atan2(row[0], row[1])) for told in streams(payload) if "GRAV" in told for row in numbers(*told["GRAV"])]


def telemetry(path, told):
    """(seconds into the video, *fix) for every GPS point, and the camera's usual lean. One moment's is off by 4 degrees when the car brakes."""
    n = next((s["index"] for s in told["streams"] if s.get("codec_tag_string") == "gpmd"), None)
    if n is None:
        return [], 0.
    packets = json.loads(subprocess.run(["ffprobe", "-v", "error", "-select_streams", str(n), "-show_entries", "packet=pts_time,duration_time,size",
                                         "-of", "json", path], check=True, capture_output=True).stdout)["packets"]
    data, at, out = run("-i", path, "-map", f"0:{n}", "-c", "copy", "-f", "data", "-"), 0, []
    lean = []
    for p in packets:
        some = fixes(data[at:at + int(p["size"])])
        lean += leans(data[at:at + int(p["size"])])
        at += int(p["size"])
        out += [(float(p["pts_time"]) + float(p["duration_time"]) * k / len(some), *x) for k, x in enumerate(some)]
    return out, float(np.median(lean)) if lean else 0.


def gpx(path):
    points = [p for p in ElementTree.parse(path).iter() if p.tag.endswith("trkpt")]
    out = []
    for p in points:
        when = datetime.fromisoformat(next(t.text for t in p if t.tag.endswith("time")).replace("Z", "+00:00"))
        out.append(((when - out[0][6]).total_seconds() if out else 0., float(p.get("lat")), float(p.get("lon")), 0., 1., 3, when))
    return out


def skips(path):
    """The parts that nobody may look at, as [from, to] in seconds: from VIDEO.skip.json beside the video, named with the video's ending (drive.360.skip.json) or without it (drive.skip.json). Where both are there, both count."""
    path = Path(path)
    names = dict.fromkeys((path.with_suffix(".skip.json"), path.with_name(path.name + ".skip.json")))
    near = [p.name for p in path.parent.glob("*") if p not in names and p.name.lower().startswith(path.stem.lower()) and "skip" in p.name.lower()[len(path.stem):]]
    if near:
        sys.exit(f"{', '.join(near)}: name it {path.stem}.skip.json, or nothing that it hides is left out")
    return [part for p in names if p.exists() for part in json.loads(p.read_text())]


def track(path):
    """The drive as arrays: seconds, x and y in real metres on the map, heading in compass degrees, and whether each point is good."""
    told = probe(path)
    beside = Path(path).with_suffix(".gpx")
    raw, lean = telemetry(path, told)
    raw = gpx(beside) if beside.exists() else raw
    if len(raw) < 3:
        sys.exit(f"{path}: no GPS")
    t = np.array([r[0] for r in raw])
    x, y = f.table(np.array([r[2] for r in raw]), np.array([r[1] for r in raw]))
    good = np.array([r[4] <= POOR and r[5] >= 3 for r in raw])
    # A point that no car could have come from the last good one to is wrong. The longest run of points that agree is the drive.
    runs, last = [[]], None
    for k in np.flatnonzero(good):
        if last is not None and math.hypot(x[k] - x[last], y[k] - y[last]) > JUMP * max(t[k] - t[last], .1) + LEVELS:
            runs.append([])
        runs[-1].append(k)
        last = k
    keep = np.array(max(runs, key=len), int)
    if len(keep) < 3:
        sys.exit(f"{path}: no good GPS")
    good = np.zeros(len(t), bool)
    good[keep] = True
    t_, x_, y_ = t[keep], x[keep], y[keep]
    ahead, behind = (np.array([np.interp(t_ + d, t_, v) for v in (x_, y_)]) for d in (.7, -.7))
    move = ahead - behind
    speed = np.hypot(*move) / 1.4
    heading = np.degrees(np.arctan2(move[0], move[1])) % 360
    # A car that stops still points where it did.
    fast = np.flatnonzero(speed > SLOW)
    if len(fast):
        here = np.arange(len(t_))
        after = np.searchsorted(fast, here).clip(0, len(fast) - 1)
        before = (after - 1).clip(0)
        heading = heading[np.where(here - fast[before] <= abs(fast[after] - here), fast[before], fast[after])]
    # Parts that nobody may look at are taken out of the drive here, for every command.
    hidden = np.zeros(len(t_), bool)
    told["skip"] = skips(path)
    for a, b in told["skip"]:
        hidden |= (t_ >= a) & (t_ <= b)
    hold = ~hidden
    if not hold.any():
        sys.exit(f"{path}: all of it is skipped")
    private = np.column_stack([x_, y_])[hidden | (np.arange(len(t_)) == 0) | (np.arange(len(t_)) == len(t_) - 1)]
    # A skipped part may be shorter than the time between two points.
    private = np.vstack([private, *(np.column_stack([np.interp((a, b), t_, v) for v in (x_, y_)]) for a, b in told["skip"])])
    return dict(t=t_[hold], x=x_[hold], y=y_[hold], heading=heading[hold], speed=speed[hold], bad=int((~good).sum()), start=raw[keep[0]][6], origin=t[keep[0]], told=told, lean=lean, private=private)


# The picture
def overlap(faces):
    """How many columns the two halves of a side face share. A MAX repeats a strip in the middle of each, where the lenses meet."""
    best, score = None, []
    middle = faces[0].shape[1] // 2
    for o in range(16, middle // 4, 2):
        off = np.mean([np.abs(a[:, middle - o:middle].astype("f4") - a[:, middle:middle + o]).mean() for a in faces])
        score.append((off, o))
    best = min(score)
    plain = np.median([s for s, _ in score])
    return best[1] if best[0] < .6 * plain else 64


def sphere(tracks, share=None):
    """The camera's two pictures as one cube map of the usual layout, which ffmpeg reads as `eac`."""
    side = tracks[0].shape[0]
    edge = (tracks[0].shape[1] - side) // 2
    faces = [[t[:, :edge], t[:, edge:edge + side], t[:, edge + side:]] for t in tracks]
    share = overlap([r[k] for r in faces for k in (0, 2)]) if share is None else share

    def whole(a):
        m = a.shape[1] // 2
        return cv2.resize(np.hstack([a[:, :m - share // 2], a[:, m + share // 2:]]), (side, side), interpolation=cv2.INTER_AREA)
    return np.vstack([np.hstack([whole(a), b, whole(c)]) for a, b, c in faces]), share


def near(told):
    """Seconds to keep away from a skipped part: EDGE, or the time between two frames where that is longer."""
    rates = [r.split("/") for s in told.get("streams", ()) if s.get("codec_type") == "video" and (r := s.get("avg_frame_rate", "0/0")) and "/" in r]
    return max([EDGE, *(1.1 * float(b) / float(a) for a, b in rates if float(a) > 0)])


class Skipped(Exception):
    """A moment in a part of the video that nobody may look at."""


def frames(path, told, at, folder):
    """What the camera saw at a moment, as a file ffmpeg can turn, and its projection. ffmpeg reads on from the last whole frame before it, and keeps nothing of what lies between."""
    if any(a - near(told) <= at <= b + near(told) for a, b in told.get("skip", ())):
        raise Skipped(at)
    videos = [s["index"] for s in told["streams"] if s["codec_type"] == "video" and s.get("width", 0) > 1000]
    if len(videos) == 1:
        run("-ss", at, "-i", path, "-map", f"0:{videos[0]}", "-frames:v", 1, folder / "all.png")
        return folder / "all.png", "e"
    run("-ss", at, "-i", path, *(a for n in (0, 1) for a in ("-map", f"0:{videos[n]}", "-frames:v", 1, folder / f"{n}.png")))
    whole, _ = sphere([cv2.imread(str(folder / f"{n}.png")) for n in (0, 1)])
    cv2.imwrite(str(folder / "all.png"), whole, [cv2.IMWRITE_PNG_COMPRESSION, 1])
    return folder / "all.png", "eac"


def view(picture, kind, yaw, pitch, fov, lean=0.):
    """A flat picture to one side. `fov` is how many degrees wide it is, and `lean` what has to be undone first so that it is level."""
    tall = 2 * math.degrees(math.atan(math.tan(math.radians(fov) / 2) * H / W))
    level = f"v360={kind}:e:roll={-lean:.2f}:w=7680:h=3840:interp=lanczos," if lean else ""
    raw = run("-i", picture, "-vf", f"{level}v360={'e' if lean else kind}:flat:yaw={(yaw + 180) % 360 - 180:.2f}:pitch={pitch:.2f}:h_fov={fov:.2f}:v_fov={tall:.2f}:w={W}:h={H}:interp=lanczos",
              "-frames:v", 1, "-f", "rawvideo", "-pix_fmt", "bgr24", "-")
    return np.frombuffer(raw, "u1").reshape(H, W, 3).copy()


class Blur:
    """Finds people and vehicles, and blurs all of each. A face or a plate too small to find is too small to read."""
    HIDE = {0, 1, 2, 3, 5, 7}  # person, bicycle, car, motorcycle, bus, truck
    SIZE = 640

    def __init__(self):
        path = os.environ.get("BAY_YOLOX")
        if not path or not Path(path).exists():
            sys.exit("BAY_YOLOX has to name object_detection_yolox_2022nov.onnx (README.md says where it is from): no photo is written unblurred")
        self.net = cv2.dnn.readNet(path)
        grid = [np.stack([a.ravel(), b.ravel(), np.full(a.size, s)], 1) for s in (8, 16, 32) for a, b in [np.meshgrid(np.arange(self.SIZE // s), np.arange(self.SIZE // s))]]
        self.grid = np.concatenate(grid).astype("f4")

    def find(self, im, least=.25):
        return self.see(im, least, self.HIDE)[0]

    def see(self, im, least, kinds):
        """The boxes of some kinds of things, and the kind of each."""
        k = self.SIZE / max(im.shape[:2])
        pad = np.full((self.SIZE, self.SIZE, 3), 114, "u1")
        small = cv2.resize(im, None, fx=k, fy=k)
        pad[:small.shape[0], :small.shape[1]] = small
        self.net.setInput(cv2.cvtColor(pad, cv2.COLOR_BGR2RGB).astype("f4").transpose(2, 0, 1)[None])
        out = self.net.forward(self.net.getUnconnectedOutLayersNames())[0].reshape(-1, 85)
        step = self.grid[:, 2:]
        middle, size = (out[:, :2] + self.grid[:, :2]) * step / k, np.exp(out[:, 2:4]) * step / k
        kind, sure = out[:, 5:].argmax(1), out[:, 4] * out[:, 5:].max(1)
        ours = (sure > least) & np.isin(kind, list(kinds))
        return np.hstack([middle - size / 2, middle + size / 2])[ours], kind[ours]

    def boxes(self, im):
        """In the whole picture, and in its quarters for what is small."""
        h, w = im.shape[:2]
        found = [self.find(im)]
        for y in (0, h // 3):
            for x in (0, w // 4, w // 2):
                some = self.find(im[y:y + 2 * h // 3, x:x + w // 2])
                found.append(some + np.array([x, y, x, y]))
        return np.concatenate(found)

    def __call__(self, im):
        soft = cv2.resize(cv2.resize(im, (im.shape[1] // 40, im.shape[0] // 40), interpolation=cv2.INTER_AREA), im.shape[1::-1], interpolation=cv2.INTER_LINEAR)
        boxes = self.boxes(im)
        for a, b, c, d in boxes:
            e = .06 * max(c - a, d - b)
            a, b, c, d = max(0, int(a - e)), max(0, int(b - e)), int(c + e), int(d + e)
            im[b:d, a:c] = soft[b:d, a:c]
        return im, len(boxes)


def sharp(im):
    return float(cv2.Laplacian(cv2.cvtColor(im, cv2.COLOR_BGR2GRAY)[H // 6:, :], cv2.CV_32F).var())


def seen(drive, site, others):
    """For each moment: whether the building is in view, how far it is, and the compass direction to its middle."""
    here = sh.points(drive["x"], drive["y"])
    away = sh.distance(here, site)
    c = site.centroid
    line = sh.linestrings(np.stack([np.column_stack([drive["x"], drive["y"]]), np.broadcast_to([c.x, c.y], (len(here), 2))], 1))
    clear = ~np.any([sh.intersects(line, q) for q in others], 0) if others else np.ones(len(here), bool)
    return (away > NEAR) & (away < FAR) & clear, away, np.degrees(np.arctan2(c.x - drive["x"], c.y - drive["y"])) % 360


def choose(drives, site, others, most):
    """The moments that show the most different sides, close ones first."""
    some = []
    for n, d in enumerate(drives):
        ok, away, look = seen(d, site, others)
        some += [(n, k, away[k], look[k]) for k in np.flatnonzero(ok)]
    best = []
    for b in sorted(some, key=lambda b: abs(b[2] - 16)):
        if len(best) < most and all(abs((b[3] - a[3] + 180) % 360 - 180) >= TURN for a in best):
            best.append(b)
    return best


def cut(queue, name, *rest):
    import job
    facts = dict(a.split("=", 1) for a in rest if re.match(r"[a-z]+=", a))
    files = [a for a in rest if not re.match(r"[a-z]+=", a)]
    mount, eye, most = float(facts.get("mount", 0)), float(facts.get("eye", 2.2)), int(facts.get("most", 8))
    blur = Blur() if facts.get("blur") != "no" else None
    folder = Path(queue).resolve() / name
    told = job.read(folder)
    mark = job.load(folder)
    # What was cut before a part was skipped goes, also when nothing new comes in its place or all of the drive is skipped now.
    parts = {Path(p).name: (skips(p), near(probe(p))) for p in files if skips(p)}

    def skipped(p):
        name, _, at = p.get("source", "").removesuffix(" s").rpartition(" at ")
        some, edge = parts.get(name, ((), 0))
        return any(a - edge <= float(at) <= b + edge for a, b in some)
    job.unphoto(folder, skipped)
    drives = [track(p) for p in files]
    others = [sh.from_wkt(w) for w in told.get("neighbors", [])]
    picks = choose(drives, mark.site, others, most)
    if not picks:
        sys.exit("the building isn't in view on this drive")
    tall = told.get("tall", 12)
    corners = np.asarray(mark.site.exterior.coords)
    for n, k, away, look in picks:
        d, best = drives[n], None
        turns = [(math.degrees(math.atan2(x - d["x"][k], y - d["y"][k])) - look + 180) % 360 - 180 for x, y in corners]
        middle = (max(turns) + min(turns)) / 2
        look = (look + middle) % 360
        fov = min(100, max(45, (max(turns) - min(turns)) * 1.25))
        # From the foot of the wall to a little over the roof, as wide as that takes.
        top, foot = math.degrees(math.atan2(tall - eye, away)) + 6, math.degrees(math.atan2(eye, away)) + 2
        fov = min(WIDE, max(fov, 2 * math.degrees(math.atan(math.tan(math.radians(top + foot) / 2) * W / H))))
        up = max(0, (top - foot) / 2)
        with tempfile.TemporaryDirectory() as tmp:
            for dt in (-.12, 0, .12):  # the sharpest of three
                at = max(0, d["t"][k] + dt)
                try:
                    picture, kind = frames(files[n], d["told"], round(at, 3), Path(tmp))
                except Skipped:
                    continue
                heading = np.degrees(np.interp(at, d["t"], np.unwrap(np.radians(d["heading"]))))
                im = view(picture, kind, look - heading - mount, up, fov, float(facts.get("lean", d["lean"])))
                if best is None or sharp(im) > best[0]:
                    best = sharp(im), im, at
            if best is None:
                continue
            sure, im, at = best
            im, hidden = blur(im) if blur else (im, None)
            cv2.imwrite(f"{tmp}/photo.jpg", im, [cv2.IMWRITE_JPEG_QUALITY, 92])
            x, y = (np.interp(at, d["t"], d[c]) for c in "xy")
            lon, lat = f.degrees(x, y)
            taken = (d["start"] + timedelta(seconds=float(at - d["origin"]))).astimezone(HERE_TIME).strftime("%Y-%m-%d") if d["start"] else ""
            job.photo(Path(queue).resolve(), name, f"{tmp}/photo.jpg", f"at={lon:.6f},{lat:.6f}", f"look={look:.1f}", f"up={up:.1f}", f"fov={fov:.1f}", f"eye={eye}",
                      f"source={Path(files[n]).name} at {at:.1f} s", f"taken={taken}", f"what=from {away:.0f} m, " + ("not blurred" if hidden is None else f"{hidden} people and vehicles blurred"))


# How the camera stood
def straight(drive, parts=8):
    """The straightest moment over 8.5 m/s in each part of a drive."""
    turn, out = np.unwrap(np.radians(drive["heading"])), []
    edges = np.linspace(drive["t"][0], drive["t"][-1], parts + 1)
    for a, b in zip(edges[:-1], edges[1:]):
        some = [(np.degrees(np.ptp(turn[abs(drive["t"] - drive["t"][k]) < 2.5])), k) for k in np.flatnonzero((drive["t"] > a) & (drive["t"] < b - 3) & (drive["speed"] > 8.5))]
        if some and min(some)[0] < 2:
            out.append(float(drive["t"][min(some)[1]]))
    return out


def axis(a, b):
    """The direction that the camera moved in between two flat pictures 90 degrees wide, as degrees to the right and down of their middle."""
    long = W / 2
    lens = np.array([[long, 0, W / 2], [0, long, H / 2], [0, 0, 1.]])
    mask = np.full(a.shape, 255, "u1")
    mask[int(H * .62):] = 0  # the car's own hood stands still
    there = dict(winSize=(31, 31), maxLevel=5)
    p = cv2.goodFeaturesToTrack(a, 2500, .005, 8, mask=mask)
    if p is None:
        return None
    q, ok, _ = cv2.calcOpticalFlowPyrLK(a, b, p, None, **there)
    back, again, _ = cv2.calcOpticalFlowPyrLK(b, a, q, None, **there)
    good = (ok.ravel() == 1) & (again.ravel() == 1) & (np.abs(p - back).reshape(-1, 2).max(1) < .7)
    x, y = (v[good].reshape(-1, 2).astype("f8") for v in (p, q))
    moved = np.hypot(*(y - x).T) > 2
    x, y = x[moved], y[moved]
    if len(x) < 60:
        return None
    essential, kept = cv2.findEssentialMat(x, y, lens, cv2.USAC_MAGSAC, .9999, .8)
    if essential is None:
        return None
    n, _, v, _ = cv2.recoverPose(essential[:3], x, y, lens, mask=kept)
    v = v.ravel() * (-1 if v.ravel()[2] < 0 else 1)
    return (math.degrees(math.atan2(v[0], v[2])), math.degrees(math.atan2(v[1], v[2]))) if n > len(x) / 2 else None


def mounted(*rest):
    """A car on a straight street moves along its heading, so where the street comes from in the picture is where the car's nose is."""
    facts = dict(a.split("=", 1) for a in rest if re.match(r"[a-z]+=", a))
    rough, right, down, lean = float(facts.get("mount", 0)), [], [], 0.
    for path in (a for a in rest if not re.match(r"[a-z]+=", a)):
        d = track(path)
        lean = d["lean"]
        for at in straight(d):
            if any(a - near(d["told"]) <= at + dt <= b + near(d["told"]) for a, b in d["told"]["skip"] for dt in (0, .5)):
                continue
            with tempfile.TemporaryDirectory() as tmp:
                seen_ = {}
                for dt in (0, .5):
                    (Path(tmp) / str(dt)).mkdir()
                    picture, kind = frames(path, d["told"], round(at + dt, 3), Path(tmp) / str(dt))
                    for side in (0, 180):
                        seen_[dt, side] = cv2.cvtColor(view(picture, kind, side - rough, 0, 90, lean), cv2.COLOR_BGR2GRAY)
            for side in (0, 180):
                if got := axis(seen_[0, side], seen_[.5, side]):
                    right.append(got[0])
                    down.append(got[1] * (1 if side else -1))
    if len(right) < 6:
        sys.exit("too few straight, fast moments to tell")
    spread = np.subtract(*np.percentile(right, [75, 25]))
    print(f"mount={rough - np.median(right):.1f}, from {len(right)} views, half of them within {spread:.1f} degrees")
    if abs(math.sin(math.radians(rough))) > .7:  # the lens looks to a side, so its lean is the car's nose going up or down
        print(f"lean={lean + np.median(down):.1f}, where the file's own sensor says {lean:.1f}")


def tell(*files):
    for p in files:
        d = track(p)
        far = float(np.hypot(np.diff(d["x"]), np.diff(d["y"])).sum())
        print(f"{Path(p).name}: {d['t'][-1] - d['t'][0]:.0f} s with GPS, {far:.0f} m, {np.median(d['speed']) * 2.237:.0f} mph, {d['bad']} bad points left out, lean {d['lean']:.1f} degrees, starts {d['start']}")


if __name__ == "__main__":
    if len(sys.argv) < 3 or sys.argv[1] not in ("track", "mount", "cut"):
        sys.exit(__doc__)
    dict(track=tell, mount=mounted, cut=cut)[sys.argv[1]](*sys.argv[2:])
