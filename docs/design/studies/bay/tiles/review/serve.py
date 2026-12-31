"""Takes pictures of the review page: starts it, runs shoot.mjs over a list of jobs, and stops it."""
import json, os, socket, subprocess, time
from pathlib import Path

HERE = Path(__file__).resolve().parent


def stand(folder, names):
    """The part of a query and the `tiles` of a job that put tiles build.py just made in place of the web's own."""
    tiles = {f"{t}.far": str(folder / f"{t}.near.glb") for t in names}
    tiles |= {p.name.removesuffix(".glb"): str(p) for t in names for p in folder.glob(f"{t}.close*.glb")}
    return "&mine=" + ",".join(names), tiles


def shoot(jobs, out):
    """`jobs` are shoot.mjs's, and `out` is a folder for its list and the page's cache."""
    port = next(s.getsockname()[1] for s in [socket.socket()] if not s.bind(("127.0.0.1", 0)))
    serve = subprocess.Popen(["node", HERE.parents[5] / "web/node_modules/vite/bin/vite.js", "-c", HERE / "vite.config.mjs", "--port", str(port), "--strictPort", "--host", "127.0.0.1"],
                             env=dict(os.environ, REVIEW_CACHE=str(out / "cache")), stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        for _ in range(100):
            with socket.socket() as s:
                if s.connect_ex(("127.0.0.1", port)) == 0:
                    break
            time.sleep(.1)
        (out / "jobs.json").write_text(json.dumps(jobs))
        subprocess.run(["node", HERE / "shoot.mjs", str(port), out / "jobs.json"], check=True)
    finally:
        serve.terminate()
        serve.wait()
