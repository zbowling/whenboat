"""Buildings drawn by hand in the tiles, one file each. README.md beside this file says how."""
import importlib, os, pkgutil
from pathlib import Path
import numpy as np, shapely as sh
from shapely import affinity
import daylight
import frame as f
from landmarks.kit import Model

# Submissions (photos/README.md) are drawn from their own folders, in place of a landmark here with the same name.
__path__[:0] = filter(None, os.environ.get("BAY_LANDMARKS", "").split(os.pathsep))


def names():
    return sorted({m.name for m in pkgutil.iter_modules(__path__) if m.name != "kit"})


class Landmark:
    def __init__(self, name):
        self.name, self.code = name, importlib.import_module(f"landmarks.{name}")
        # A landmark is drawn from the scan, so it moves onto the maps with it.
        self.x, self.y = (float(v - off) for v, off in zip(f.table(*self.code.PLACE), f.SCAN))
        self.turn = getattr(self.code, "TURN", 0)
        self.site = self.place(self.code.SITE)
        # Where the model has a ground of its own, lower than the land around it.
        self.hole = self.place(self.code.OWN_GROUND) if hasattr(self.code, "OWN_GROUND") else None

    def place(self, ring):
        return affinity.translate(affinity.rotate(sh.Polygon(ring), self.turn, origin=(0, 0)), self.x, self.y)

    def draw(self, mesh, height, plain):
        """`height` is the table's height of the ground at a place."""
        ring = np.asarray(sh.segmentize(self.site.exterior, 5).coords)
        foot = float(np.min(height(*ring.T)))
        drape = height if getattr(self.code, "DRAPE", False) else None
        model = Model(mesh, self.x, self.y, foot, self.turn, drape, getattr(self.code, "SLANT", None))
        first = len(mesh.p)
        self.code.draw(model, plain)
        if not plain and self.name in SHADED:
            daylight.shade(mesh, first)
        if not plain:
            # Machines were measured where they stand, so nothing slants them again.
            straight = Model(mesh, self.x, self.y, foot, self.turn, drape)
            for spot in getattr(self.code, "MACHINES", ()):
                straight.machine(*spot)


SHADED = set((Path(__file__).parent.parent / "seen/shaded.txt").read_text().split())


only = None  # the names to load, or all of them


def load():
    return [Landmark(n) for n in names() if only is None or n in only]
