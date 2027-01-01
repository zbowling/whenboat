"""Checks footage.py on a drive made up here: python3 photos/test_footage.py [PHOTO.jpg QUEUE NAME]

The camera's GPS packets are written by hand in both forms it uses. With a photo and a job, a whole drive past the job's building is made: a
.360 file whose pictures hold the photo in the building's direction, laid out as a MAX does, and a .gpx beside it.
Then `cut` has to find the building. No real .360 file is in the repository."""
import math, struct, subprocess, sys, tempfile
from datetime import datetime, timedelta, timezone
from pathlib import Path
import cv2, numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import footage, frame as f


def item(key, kind, size, count, data):
    return key.encode() + kind.encode() + struct.pack(">BH", size, count) + data + b"\0" * (-len(data) % 4)


def nest(key, *parts):
    data = b"".join(parts)
    return item(key, "\0", 1, len(data), data)


def packets():
    row = struct.pack(">lllllllSS".replace("l", "i").replace("S", "H"), 377658590, -1222437140, 5000, 11176, 1118, 9861, 43200500, 180, 3)
    scale = struct.pack(">9i", 10**7, 10**7, 1000, 1000, 100, 1, 1000, 100, 1)
    new = nest("DEVC", nest("STRM", item("STNM", "c", 1, 3, b"GPS"), item("SCAL", "l", 4, 9, scale), item("TYPE", "c", 1, 9, b"lllllllSS"), item("GPS9", "?", 32, 2, row * 2)))
    (lat, lon, speed, dop, fix, when), again = footage.fixes(new)
    assert (round(lat, 6), round(lon, 6), round(speed, 2), dop, fix) == (37.765859, -122.243714, 11.18, 1.8, 3), (lat, lon, speed, dop, fix)
    assert when == datetime(2026, 12, 31, 12, 0, 0, 500000, tzinfo=timezone.utc), when
    old = nest("DEVC", nest("STRM", item("GPSF", "L", 4, 1, struct.pack(">I", 3)), item("GPSU", "U", 16, 1, b"261231120000.500"), item("GPSP", "S", 2, 1, struct.pack(">H", 180)),
                                    item("SCAL", "l", 4, 5, struct.pack(">5i", 10**7, 10**7, 1000, 1000, 100)),
                                    item("GPS5", "l", 20, 1, struct.pack(">5i", 377658590, -1222437140, 5000, 11176, 1118))))
    assert footage.fixes(old)[0][3:5] == (1.8, 3)
    grav = nest("DEVC", nest("STRM", item("SCAL", "s", 2, 1, struct.pack(">h", 32767)), item("GRAV", "s", 6, 1, struct.pack(">3h", 10453, 31031, -983))))
    assert round(footage.leans(grav)[0], 1) == 18.6, footage.leans(grav)
    print("GPS and gravity packets: ok")


def level():
    """A camera that looks to the left and leans: with the lean undone, what was level ahead is level again."""
    mark = np.full((300, 400, 3), 120, "u1")
    mark[140:160] = (0, 0, 255)
    with tempfile.TemporaryDirectory() as tmp:
        cv2.imwrite(f"{tmp}/e.png", around(mark, 90, 0, 60))
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", f"{tmp}/e.png", "-vf", "v360=e:e:roll=18", "-frames:v", "1", f"{tmp}/lean.png"], check=True)
        im = footage.view(f"{tmp}/lean.png", "e", 90, 0, 60, 18)
    red = (im[:, :, 2] > 200) & (im[:, :, 1] < 60)
    left, right = (np.flatnonzero(red[:, x]).mean() for x in (400, 1200))
    assert abs(left - right) < 4 and abs(left - footage.H / 2) < 12, (left, right)
    print("lean: ok")


def axis():
    """Two pictures of scattered points, by a camera that moves mostly ahead and 5 degrees to the left."""
    some = np.random.default_rng(4)
    at = np.column_stack([some.uniform(-20, 20, 900), some.uniform(-12, 1, 900), some.uniform(8, 60, 900)])
    way = 4 * np.array([math.sin(math.radians(-5)), 0, math.cos(math.radians(-5))])
    dots = [some.integers(0, 255, (9, 9), "u1", True) for _ in at]
    pictures = []
    for move in (0 * way, way):
        im = np.full((footage.H, footage.W), 128, "u1")
        for (x, y, z), dot in sorted(zip(at - move, dots), key=lambda v: -v[0][2]):
            u, v = footage.W / 2 * (1 + x / z), footage.H / 2 + footage.W / 2 * y / z
            if z > 1 and 9 < u < footage.W - 9 and 9 < v < footage.H - 9:
                whole = cv2.warpAffine(cv2.resize(dot, (13, 13)), np.float32([[1, 0, u % 1], [0, 1, v % 1]]), (13, 13), borderMode=cv2.BORDER_REPLICATE)
                a, b = int(v) - 6, int(u) - 6
                if a >= 0 and b >= 0 and im[a:a + 13, b:b + 13].shape == (13, 13):
                    im[a:a + 13, b:b + 13] = whole
        pictures.append(cv2.GaussianBlur(im, (3, 3), 0))
    got = footage.axis(*pictures)
    assert got and abs(got[0] + 5) < 1 and abs(got[1]) < 1, got
    print("way of travel: ok")


def around(im, yaw, pitch, fov, w=4096):
    """A 360 picture that is gray but for a flat one, `yaw` degrees to the right of ahead and `pitch` up."""
    lon, lat = np.meshgrid((np.arange(w) + .5) / w * 2 * math.pi - math.pi - math.radians(yaw), math.pi / 2 - (np.arange(w // 2) + .5) / w * 2 * math.pi)
    x, y, z = np.cos(lat) * np.sin(lon), np.sin(lat), np.cos(lat) * np.cos(lon)
    c, s_ = math.cos(math.radians(pitch)), math.sin(math.radians(pitch))
    y, z = y * c - z * s_, z * c + y * s_
    long = im.shape[1] / 2 / math.tan(math.radians(fov) / 2)
    with np.errstate(all="ignore"):
        u, v = im.shape[1] / 2 + x / z * long, im.shape[0] / 2 - y / z * long
    u[z <= .05] = -9
    return cv2.remap(im, u.astype("f4"), v.astype("f4"), cv2.INTER_AREA, borderMode=cv2.BORDER_CONSTANT, borderValue=(120, 120, 120))


def skipped():
    """No frame is decoded in a skipped part, nor so close to it that the next frame is in it."""
    told = dict(skip=[[10, 20]], streams=[])
    for at in (9.95, 10, 15, 20.05):
        try:
            footage.frames("nothing", told, at, Path("."))
        except footage.Skipped:
            continue
        raise AssertionError(f"{at} s was decoded")
    print("skipped parts: ok")


def drive(photo, queue, name):
    """Along the building's nearest street at 9 m/s, a picture a second, with a few bad points at the start."""
    import job, shapely as sh
    folder = Path(queue).resolve() / name
    told, mark = job.read(folder), job.load(folder)
    p = next(p for p in told["photos"] if p.get("at"))
    x0, y0 = map(float, f.table(*p["at"]))
    c = mark.site.centroid
    toward = math.atan2(c.y - y0, c.x - x0)
    along = np.array([math.cos(toward + math.pi / 2), math.sin(toward + math.pi / 2)])
    heading = math.degrees(math.atan2(*along)) % 360
    s, seconds = 1344, 9
    with tempfile.TemporaryDirectory() as tmp:
        tmp = Path(tmp)
        points = []
        for k in range(seconds):
            x, y = np.array([x0, y0]) + along * 9 * (k - seconds // 2)
            lon, lat = f.degrees(x + (300 if k == 0 else 0), y)
            points.append(f'<trkpt lat="{lat:.7f}" lon="{lon:.7f}"><time>{(datetime(2027, 1, 2, tzinfo=timezone.utc) + timedelta(seconds=k)).isoformat()}</time></trkpt>')
            yaw = (math.degrees(math.atan2(c.x - x, c.y - y)) - heading + 180) % 360 - 180
            cv2.imwrite(str(tmp / "e.png"), around(cv2.imread(photo), yaw, 12, 66))
            subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", tmp / "e.png", "-vf", f"format=gbrp,v360=e:eac:w={3 * s}:h={2 * s}", "-frames:v", "1", tmp / "eac.png"], check=True)
            whole = cv2.imread(str(tmp / "eac.png"))
            for r in (0, 1):
                a, b, d = (whole[r * s:(r + 1) * s, q * s:(q + 1) * s] for q in range(3))

                def halves(face):  # as wide as the camera's, with a strip of the middle twice
                    face = cv2.resize(face, (1312, s))
                    return np.hstack([face[:, :688], face[:, 624:]])
                cv2.imwrite(str(tmp / f"{r}-{k}.png"), np.hstack([halves(a), b, halves(d)]))
        (tmp / "drive.gpx").write_text(f"<gpx><trk><trkseg>{''.join(points)}</trkseg></trk></gpx>")
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-framerate", "1", "-i", tmp / "0-%d.png", "-framerate", "1", "-i", tmp / "1-%d.png", "-map", "0", "-map", "1",
                        "-c:v", "libx264", "-preset", "ultrafast", "-crf", "16", "-pix_fmt", "yuv420p", "-r", "8", "-f", "mp4", tmp / "drive.360"], check=True)
        first = cv2.imread(str(tmp / f"0-{seconds // 2}.png")), cv2.imread(str(tmp / f"1-{seconds // 2}.png"))
        print("strip found:", footage.sphere(first)[1], "of 64")
        footage.tell(str(tmp / "drive.360"))
        footage.cut(queue, name, str(tmp / "drive.360"), "most=3")


if __name__ == "__main__":
    packets()
    level()
    axis()
    skipped()
    if len(sys.argv) > 3:
        drive(*sys.argv[1:4])
