"""Reads a tile's laser scan and aerial photo. Usage: fetch.py CACHE area i j"""
import io, json, math, sys, time, warnings
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import laspy, numpy as np, requests
from PIL import Image
from scipy import ndimage as nd
import frame as f

BUCKET = "https://s3-us-west-2.amazonaws.com/usgs-lidar-public/"
PHOTO = "https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/export"
ELEVATION = "https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer/exportImage"
http = requests.Session()
http.mount("https://", requests.adapters.HTTPAdapter(pool_maxsize=32, max_retries=6))


def get(url):
    """A file, asked for again when the connection breaks half way."""
    for wait in (1, 3, 9, None):
        try:
            return http.get(url, timeout=60)
        except (requests.exceptions.ChunkedEncodingError, requests.exceptions.ConnectionError):
            if wait is None:
                raise
            time.sleep(wait)


def aerial(w, s, e, n, side):
    """The aerial photo of a box in degrees, `side` pixels square, its first row in the south."""
    # The server widens the box to fit the picture unless a pixel covers as many degrees both ways.
    tall = round(side * (n - s) / (e - w))
    found = requests.get(PHOTO, params=dict(bbox=f"{w},{s},{e},{n}", bboxSR=4326, imageSR=4326, size=f"{side},{tall}",
                                            format="jpg", f="image"), timeout=90)
    return np.asarray(Image.open(io.BytesIO(found.content)).convert("RGB").resize((side, side), Image.LANCZOS))[::-1]


def heights(w, s, e, n, side):
    """The elevation map of a box in degrees, `side` cells square, its first row in the south."""
    found = requests.get(ELEVATION, params=dict(bbox=f"{w},{s},{e},{n}", bboxSR=4326, imageSR=4326, size=f"{side},{round(side * (n - s) / (e - w))}",
                                                format="tiff", pixelType="F32", f="image"), timeout=90)
    found.raise_for_status()
    return np.asarray(Image.open(io.BytesIO(found.content)).resize((side, side), Image.BILINEAR))[::-1]


def nodes(scan, box, pool):
    x0, y0, x1, y1 = box
    info = get(BUCKET + scan + "/ept.json").json()
    b = info["bounds"]
    side = b[3] - b[0]
    # Points about 0.3 m apart where the scan is densest: 10 or more to a square metre.
    deepest = math.ceil(math.log2(side / info["span"] / .84))

    def near(key):
        d, x, y, _ = key
        c = side / 2**d
        return b[0] + x*c < x1 and b[0] + (x+1)*c > x0 and b[1] + y*c < y1 and b[1] + (y+1)*c > y0
    todo, found = ["0-0-0-0"], {}
    while todo:
        pages = pool.map(lambda k: get(f"{BUCKET}{scan}/ept-hierarchy/{k}.json").json(), todo)
        todo = []
        for page in list(pages):
            for k, count in page.items():
                key = tuple(map(int, k.split("-")))
                if key[0] <= deepest and near(key):
                    if count == -1:
                        todo.append(k)
                    elif count:
                        found[k] = count
    return found


def read(cache, area, i, j):
    out = Path(cache) / f"{area}-{i}-{j}.npz"
    if out.exists():
        return
    box = f.bounds(i, j, f.EDGE)
    w, s = f.degrees(*box[:2])
    e, n = f.degrees(*box[2:])
    west, south = f.mercator(w, s)
    east, north = f.mercator(e, n)
    side = round((box[2] - box[0]) / f.CELL)
    if not f.AREAS[area]["scans"]:
        # No scan covers it whole: bare ground from the elevation map.
        level = heights(w, s, e, n, side).astype("f4")
        np.savez_compressed(out, ground=level, solid=level, high=level, deck=np.full((side, side), -99, "f4"), photo=aerial(w, s, e, n, side // 2))
        print(area, i, j, "elevation map", flush=True)
        return
    with ThreadPoolExecutor(24) as pool:
        scans = {name: nodes(name, (west, south, east, north), pool) for name in f.AREAS[area]["scans"]}

        def points(node):
            scan, key = node
            las = laspy.read(io.BytesIO(get(f"{BUCKET}{scan}/ept-data/{key}.laz").content))
            x, y = np.asarray(las.x), np.asarray(las.y)
            inside = (x >= west) & (x < east) & (y >= south) & (y < north)
            col = ((x[inside] - west) / (east - west) * side).astype("i4")
            row = ((y[inside] - south) / (north - south) * side).astype("i4")
            last = np.asarray(las.return_number == las.number_of_returns)[inside]
            return row * side + col, np.asarray(las.z)[inside].astype("f4"), np.asarray(las.classification)[inside].astype("u1"), last
        # A county's scans end along straight lines: a tile on one takes its points from both sides.
        read_ = [r for r in pool.map(points, [(name, key) for name in scans for key in scans[name]]) if len(r[0])]
        # Where they have nothing for 15 m around, the older scans fill in, one after the other.
        block = round(4 / f.CELL)
        wide = side // block + 1

        def spot(at):
            return at // side // block * wide + at % side // block
        older = f.AREAS[area].get("older", ())
        for old in older:
            has = np.bincount(spot(np.concatenate([np.zeros(0, int), *(r[0] for r in read_)])), minlength=wide * wide).reshape(wide, wide) > 0
            hole = ~nd.binary_dilation(has, np.ones((3, 3)), iterations=4).ravel()
            for at, *rest in pool.map(points, [(old, key) for key in nodes(old, (west, south, east, north), pool)]) if hole.any() else ():
                here = hole[spot(at)]
                if here.any():
                    read_.append((at[here], *(v[here] for v in rest)))
    if not read_:
        raise SystemExit(f"No scan of {area} {i} {j}")
    at, z, kind, last = (np.concatenate(c) for c in zip(*read_))
    fine = ~np.isin(kind, (7, 18)) & (z < 600)

    def top(chosen):
        a = np.full(side * side, -99, "f4")
        np.maximum.at(a, at[chosen], z[chosen])
        return a.reshape(side, side)

    def fill(a, known):
        return a[tuple(nd.distance_transform_edt(~known, return_distances=False, return_indices=True))]
    ground = kind == 2
    count = np.bincount(at[ground], minlength=side*side).reshape(side, side)
    total = np.bincount(at[ground], z[ground], minlength=side*side).reshape(side, side)
    known = count > 0
    level = fill(np.where(known, total / np.maximum(count, 1), 0), known) if known.any() else np.zeros((side, side))
    level = nd.gaussian_filter(nd.median_filter(level[::2, ::2], 5), 2).repeat(2, 0).repeat(2, 1)[:side, :side]
    solid, high, deck = top(fine & last), top(fine), top(kind == 17)
    try:
        photo = aerial(w, s, e, n, side // 2)
    except Exception:
        warnings.warn(f"No photo of {area} {i} {j}")
        photo = np.full((side//2, side//2, 3), 150, "u1")
    np.savez_compressed(out, ground=level.astype("f4"), solid=fill(solid, solid > -90), high=np.where(high > -90, high, level),
                        deck=deck, photo=photo)
    print(area, i, j, *(name for name in scans if scans[name]), *older, round(len(z) / 1e6, 1), "M points", flush=True)


if __name__ == "__main__":
    read(sys.argv[1], sys.argv[2], *map(int, sys.argv[3:5]))
