"""Buildings drawn by hand in the tiles, one file each. README.md beside this file says how."""
import importlib, pkgutil
import numpy as np, shapely as sh
from shapely import affinity
import frame as f
from landmarks.kit import Model


def names():
    return sorted(m.name for m in pkgutil.iter_modules(__path__) if m.name != "kit")


class Landmark:
    def __init__(self, name):
        self.name, self.code = name, importlib.import_module(f"landmarks.{name}")
        self.x, self.y = (float(v) for v in f.table(*self.code.PLACE))
        self.turn = getattr(self.code, "TURN", 0)
        q = affinity.rotate(sh.Polygon(self.code.SITE), self.turn, origin=(0, 0))
        self.site = affinity.translate(q, self.x, self.y)

    def draw(self, mesh, height, plain):
        """`height` is the table's height of the ground at a place."""
        ring = np.asarray(sh.segmentize(self.site.exterior, 5).coords)
        foot = float(np.min(height(*ring.T)))
        self.code.draw(Model(mesh, self.x, self.y, foot, self.turn), plain)


only = None  # the names to load, or all of them


def load():
    return [Landmark(n) for n in names() if only is None or n in only]
