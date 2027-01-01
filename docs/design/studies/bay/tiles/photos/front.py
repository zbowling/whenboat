"""Flattens a building's photos onto its walls: straight on and to scale, so that places and sizes can be read off a ruler.

front.py QUEUE WORK NAME...    NAME/flat/SIDE.jpg for each side that a photo shows, the best two views under each other

The ruler is in metres from the wall's left end and its foot. The camera's place is off by a metre or so, so the building can sit to one side of it.
README.md beside this file says how a drawing uses it, and homes.py flattens ordinary homes with it."""
import json, math, sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
import cv2, numpy as np

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE.parent), str(HERE)]
import frame as f, job

PX = 48  # pixels of a flat picture for each metre
OVER = 1.5  # metres of the picture beyond the wall's ends and its top
SHIFT = 1., -.2  # where a place on the map is in the scan, metres east and north
DROP = .6  # metres below the wall's foot


def walls(mark):
    """The sides of a building that can have a front: name, and its two ends from left to right seen from outside, in metres on the map."""
    ring = np.array(getattr(mark.code, "OUTLINE", mark.code.SITE), float)
    if slant := getattr(mark.code, "SLANT", None):
        ring[:, 1] += slant[0] * ring[:, 0] * np.clip((slant[2] - ring[:, 1]) / (slant[2] - slant[1]), 0, 1)
    (x0, y0), (x1, y1) = ring.min(0), ring.max(0)
    corner = lambda x, y: min(ring, key=lambda p: math.hypot(*(p - (x, y))))
    fl, fr, bl, br = corner(x0, y0), corner(x1, y0), corner(x0, y1), corner(x1, y1)
    t = math.radians(mark.turn)
    world = lambda p: np.array([mark.x + p[0] * math.cos(t) - p[1] * math.sin(t), mark.y + p[0] * math.sin(t) + p[1] * math.cos(t)])
    return {k: (world(a), world(b)) for k, (a, b) in dict(front=(fl, fr), left=(bl, fl), right=(fr, br)).items() if math.hypot(*(b - a)) > 3}


def onto(photo, size, a, b, tall, foot, ground):
    """The matrix from a flat picture of the wall a-b to a photo's pixels, and how good a view it is: 0 is none."""
    w, h = size
    at = np.array([float(v) for v in f.table(*photo["at"])]) + SHIFT
    along = (b - a) / np.linalg.norm(b - a)
    out = np.array([along[1], -along[0]])
    away = float((at - (a + b) / 2) @ out)
    if away < 2:
        return None, 0
    look, up = math.radians(photo.get("look", 0)), math.radians(photo.get("up", 0))
    ahead = np.array([math.sin(look) * math.cos(up), math.cos(look) * math.cos(up), math.sin(up)])
    right = np.array([math.cos(look), -math.sin(look), 0])
    focal = w / 2 / math.tan(math.radians(photo.get("fov", 70)) / 2)
    eye = np.array([*at, ground(*at) + photo.get("eye", job.EYE)])
    k = np.array([[focal, 0, w / 2], [0, -focal, h / 2], [0, 0, 1]]) @ np.stack([right, np.cross(right, ahead), ahead])
    # A flat picture's pixel (u, v) is the wall's point a + along (u / PX - OVER), at tall + OVER - v / PX over its foot.
    plane = np.stack([np.append(along, 0) / PX, [0, 0, -1 / PX], np.append(a - along * OVER, foot + tall + OVER) - eye], 1)
    m = k @ plane
    wide = np.linalg.norm(b - a)
    seen = 0
    for s in np.linspace(.05, .95, 10):
        q = m @ [(OVER + s * wide) * PX, (OVER + tall * .5) * PX, 1]
        seen += q[2] > 0 and 0 < q[0] / q[2] < w and 0 < q[1] / q[2] < h
    far = np.linalg.norm(at - (a + b) / 2)
    return m, seen / 10 * away / far / max(far, 8)


def flat(queue, work, name):
    folder = queue / name
    told, mark = job.read(folder), job.load(folder)
    region, height = job.ground(work, job.squares(mark.site)[0][0])
    ground = lambda x, y: float(region.ground(np.array([x]), np.array([y]))[0])
    (folder / "flat").mkdir(exist_ok=True)
    made = {}
    for side, (a, b) in walls(mark).items():
        middle = (a + b) / 2
        along = (b - a) / np.linalg.norm(b - a)
        inside = middle - np.array([along[1], -along[0]]) * 2.5
        foot = ground(*middle)
        tall = float(np.nanmedian([region.pick(np.array([p[0]]), np.array([p[1]]), lambda g, x, y: g.sample("solid", x, y, 0))[0]
                                for p in (inside + along * s for s in np.linspace(-.4, .4, 9) * np.linalg.norm(b - a))])) - foot
        if not tall > 2:
            tall = told["tall"]
        size = round((np.linalg.norm(b - a) + 2 * OVER) * PX), round((tall + OVER + DROP) * PX)
        views = []
        for p in told["photos"]:
            if not p.get("at"):
                continue
            im = cv2.imread(str(folder / "photos" / p["file"]))
            if im is None:
                continue
            m, good = onto(p, im.shape[1::-1], a, b, tall, foot, ground)
            if good > (.012 if side == "front" else .02):
                views.append((good, cv2.warpPerspective(im, m, size, flags=cv2.INTER_AREA | cv2.WARP_INVERSE_MAP), p["file"]))
        if not views:
            continue
        views.sort(key=lambda v: -v[0])
        best = views[0][1]
        cv2.imwrite(str(folder / "flat" / f"{side}-1.png"), best)
        rows = [best]
        for n, v in enumerate(views[1:2], 2):
            other = register(best, v[1])
            cv2.imwrite(str(folder / "flat" / f"{side}-{n}.png"), other)
            rows.append(other)
        cv2.imwrite(str(folder / "flat" / f"{side}.jpg"), sheet(rows, tall), [cv2.IMWRITE_JPEG_QUALITY, 88])
        made[side] = dict(wide=round(float(np.linalg.norm(b - a)), 2), tall=round(tall, 2), photos=[v[2] for v in views[:2]])
    (folder / "flat" / "sides.json").write_text(json.dumps(made) + "\n")
    return name, made


def register(one, two):
    """Moves a second view over the first: cameras are off by a metre."""
    gray = [cv2.GaussianBlur(cv2.cvtColor(i, cv2.COLOR_BGR2GRAY), (0, 0), 4).astype("f4") for i in (one, two)]
    edge = [cv2.magnitude(cv2.Sobel(g, cv2.CV_32F, 1, 0), cv2.Sobel(g, cv2.CV_32F, 0, 1)) for g in gray]
    (x, y), sure = cv2.phaseCorrelate(edge[0], edge[1], cv2.createHanningWindow(edge[0].shape[::-1], cv2.CV_32F))
    if sure < .03 or max(abs(x), abs(y)) > 2.5 * PX:
        return two
    return cv2.warpAffine(two, np.float32([[1, 0, -x], [0, 1, -y]]), two.shape[1::-1])


def sheet(rows, tall):
    """The views under each other with a ruler: x from the wall's left end and z from its foot."""
    out = []
    for im in rows:
        im = im.copy()
        h, w = im.shape[:2]
        for k in range(-1, int(w / PX)):
            x = round((k + OVER) * PX)
            cv2.line(im, (x, h - (22 if k % 5 else 34)), (x, h), (255, 255, 255), 2)
            if k % 2 == 0:
                mark(im, str(k), (x + 3, h - 6))
        for k in range(0, int(tall + OVER) + 1):
            y = round((tall + OVER - k) * PX)
            cv2.line(im, (0, y), (18, y), (255, 255, 255), 2)
            mark(im, str(k), (20, y + 5))
        out += [im, np.full((8, w, 3), 255, "u1")]
    out = np.concatenate(out[:-1])
    k = min(1, 1500 / max(out.shape[:2]))
    return cv2.resize(out, None, fx=k, fy=k, interpolation=cv2.INTER_AREA)


def mark(im, words, at):
    cv2.putText(im, words, at, cv2.FONT_HERSHEY_SIMPLEX, .55, (0, 0, 0), 4, cv2.LINE_AA)
    cv2.putText(im, words, at, cv2.FONT_HERSHEY_SIMPLEX, .55, (255, 255, 255), 1, cv2.LINE_AA)


if __name__ == "__main__":
    if len(sys.argv) < 4:
        sys.exit(__doc__)
    queue, work, *names = sys.argv[1:]
    with ProcessPoolExecutor(min(6, len(names))) as pool:
        for done in [pool.submit(flat, Path(queue).resolve(), Path(work).resolve(), n) for n in names]:
            print(*done.result())
