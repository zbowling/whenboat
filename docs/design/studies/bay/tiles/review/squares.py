"""Takes pictures of whole squares of the map beside the aerial photo, for a check by eye or by a vision model.
Usage: squares.py OUT i,j [i,j ...]

Each square is one tile's ground. OUT/i,j/ gets photo.jpg and top.jpg, which show the same ground from straight above
with north up, and four pictures from the air, named by the side the camera stands on. Nothing in the repository changes."""
import io, json, os, socket, subprocess, sys, time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import numpy as np, requests
from PIL import Image

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
import frame as f

PHOTO = "https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/export"
SIZE = 924  # pixels
METRES = f.SIDE * f.SCALE
SIDES = dict(south=0, west=90, north=180, east=270)  # where the camera stands, and the way it looks


def photo(i, j, path):
    if path.exists():
        return
    x0, y0, x1, y1 = f.bounds(i, j)
    (w, s), (e, n) = f.degrees(x0, y0), f.degrees(x1, y1)
    tall = round(SIZE * (n - s) / (e - w))  # the server widens a box whose pixels aren't square in degrees
    for wait in (2, 6, None):
        try:
            found = requests.get(PHOTO, params=dict(bbox=f"{w},{s},{e},{n}", bboxSR=4326, imageSR=4326, size=f"{SIZE},{tall}", format="jpg", f="image"), timeout=60)
            Image.open(io.BytesIO(found.content)).convert("RGB").resize((SIZE, SIZE), Image.LANCZOS).save(path, quality=88)
            return
        except Exception:
            if wait is None:
                raise
            time.sleep(wait)


def jobs(i, j, out):
    x, z = (i + .5) * f.SIDE, -(j + .5) * f.SIDE
    here = f"x={x:.6f}&z={z:.6f}&w={SIZE}&h={SIZE}"
    yield dict(query=f"{here}&tilt=89.9&zoom={2 / f.SIDE:.2f}", out=str(out / "top.png"))
    for name, look in SIDES.items():
        yield dict(query=f"{here}&tilt=35&look={look}&zoom={2 / f.SIDE:.2f}", out=str(out / f"{name}.png"))


def main(out, squares):
    out = Path(out).resolve()
    port = next(s.getsockname()[1] for s in [socket.socket()] if not s.bind(("127.0.0.1", 0)))
    todo = []
    for i, j in squares:
        (out / f"{i},{j}").mkdir(parents=True, exist_ok=True)
        todo += jobs(i, j, out / f"{i},{j}")
    with ThreadPoolExecutor(6) as pool:
        photos = [pool.submit(photo, i, j, out / f"{i},{j}" / "photo.jpg") for i, j in squares]
        serve = subprocess.Popen(["node", HERE.parents[5] / "web/node_modules/vite/bin/vite.js", "-c", HERE / "vite.config.mjs", "--port", str(port), "--strictPort", "--host", "127.0.0.1"],
                                 env=dict(os.environ, REVIEW_CACHE=str(out / "cache")), stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        try:
            for _ in range(100):
                with socket.socket() as s:
                    if s.connect_ex(("127.0.0.1", port)) == 0:
                        break
                time.sleep(.1)
            (out / "jobs.json").write_text(json.dumps(todo))
            subprocess.run(["node", HERE / "shoot.mjs", str(port), out / "jobs.json"], check=True)
        finally:
            serve.terminate()
        for p in photos:
            p.result()
    for job in todo:
        p = Path(job["out"])
        Image.open(p).convert("RGB").save(p.with_suffix(".jpg"), quality=88)
        p.unlink()


if __name__ == "__main__":
    main(sys.argv[1], [tuple(map(int, a.split(","))) for a in sys.argv[2:]])
