"""Raised roads: a deck of the mapped lanes at the height the laser scan gives, with barriers, lane lines and columns."""
import math
from collections import defaultdict
import numpy as np, shapely as sh
from scipy import ndimage as nd
import frame as f

DECK, PAVED, WHITE, SIDE = "a6b3bb", "3e6074", "f2f2ee", "bbcbd0"
STEP = 6


def number(text, otherwise):
    try:
        return int(str(text).split(";")[0])
    except ValueError:
        return otherwise


def raised(tags):
    if tags.get("name") in f.CROSSINGS:
        return False
    return tags.get("bridge", "no") != "no" and tags.get("highway", "").startswith(("motorway", "trunk", "primary", "secondary"))


class Highways:
    def __init__(self, ways, grid):
        """`ways`: tags and points in real metres. All the raised ones share their joints' heights."""
        self.ways = []
        for tags, points in ways:
            line = sh.LineString(points)
            if line.length < 3:
                continue
            fast = tags["highway"].startswith("motorway")
            lanes = max(1, number(tags.get("lanes"), 2))
            n = max(2, math.ceil(line.length / STEP) + 1)
            at = np.array([line.interpolate(t, normalized=True).coords[0] for t in np.linspace(0, 1, n)])
            self.ways.append(dict(line=line, at=at, lanes=lanes, fast=fast, wide=lanes * 3.65 + (2.6 if fast else 4.5),
                                  layer=number(tags.get("layer"), 1), ends=(points[0], points[-1])))
        tree = sh.STRtree([w["line"] for w in self.ways])
        for w in self.ways:
            above = [self.ways[i] for i in tree.query(w["line"].buffer(8)) if self.ways[i]["layer"] > w["layer"]]
            over = sh.union_all([a["line"].buffer(a["wide"] / 2 + 1) for a in above])
            z = grid.deck(*w["at"].T)
            z[sh.contains_xy(over, *w["at"].T)] = np.nan
            ground, base = grid.ground(*w["at"].T), grid.base(*w["at"].T)
            z[z < ground - 1] = np.nan
            w["ground"], w["base"], w["seen"] = ground, base, z
        joints = defaultdict(list)
        for w in self.ways:
            for end, i in zip(w["ends"], (0, -1)):
                near = w["seen"][:4] if i == 0 else w["seen"][-4:]
                key = tuple(np.round(end, 1))
                joints[key].append((float(np.nanmedian(near)) if np.isfinite(near).any() else np.nan, float(w["ground"][i])))
        for w in self.ways:
            ends = []
            for end in w["ends"]:
                found = joints[tuple(np.round(end, 1))]
                seen = [a for a, _ in found if np.isfinite(a)]
                # A lone end meets a street on the ground.
                ends.append(found[0][1] if len(found) == 1 or not seen else float(np.mean(seen)))
            z, t = w["seen"], np.arange(len(w["at"]))
            known = np.isfinite(z)
            known[[0, -1]] = False
            z = np.interp(t, np.r_[0, t[known], t[-1]], np.r_[ends[0], z[known], ends[1]])
            if len(z) > 6:
                z = nd.gaussian_filter1d(nd.median_filter(z, 5, mode="nearest"), 1.5, mode="nearest")
            fade = np.minimum(1, np.minimum(t, t[::-1]) / 4)
            z = np.interp(t, [0, t[-1]], ends) * (1 - fade) + z * fade
            w["z"] = np.maximum(z, w["ground"])
        for w in self.ways:
            along = np.gradient(w["at"], axis=0)
            along /= np.linalg.norm(along, axis=1)[:, None] + 1e-9
            w["side"] = np.column_stack([-along[:, 1], along[:, 0]])
            base = nd.gaussian_filter1d(w["base"], 3, mode="nearest") if len(w["at"]) > 8 else w["base"]
            w["low"] = f.stand(*w["at"].T, w["ground"], w["base"])
            w["high"] = np.maximum(f.stand(*w["at"].T, base) + (w["z"] - base) * f.TALL / f.SCALE, w["low"])
            w["area"] = w["line"].buffer(w["wide"] / 2, cap_style="flat")
        self.tree = sh.STRtree([w["area"] for w in self.ways])

    def covered(self, w, points, z):
        """Where another deck lies at the same height, which needs no barrier between the two."""
        hidden = np.zeros(len(points), bool)
        for i in self.tree.query(w["area"]):
            o = self.ways[i]
            if o is w:
                continue
            inside = sh.contains_xy(o["area"].buffer(-.4), *points.T)
            if inside.any():
                nearest = np.linalg.norm(points[inside][:, None] - o["at"][None], axis=2).argmin(1)
                hidden[inside] |= abs(o["z"][nearest] - z[inside]) < 2.5
        return hidden

    def ramps(self, tile):
        """The ends of the decks, where they take the place of the ground."""
        out = [sh.Point()]
        for w in self.ways:
            if w["area"].intersects(tile):
                on = w["high"] - w["low"] < 1.6 * f.TALL / f.SCALE
                for i in np.flatnonzero(on[:-1] & on[1:]):
                    out.append(sh.LineString(w["at"][i:i+2]).buffer(w["wide"] / 2, cap_style="flat"))
        return sh.union_all(out).buffer(.3, join_style="mitre").buffer(-.3, join_style="mitre")

    def widen(self, m, tile, ahead, plain):
        """The last stretch of I-80, as wide as the bridge at its end, which is slim close in and wide from afar."""
        start, shore, far = (np.array(p) * f.SCALE for p in (f.WIDENS, f.SHORE, f.BRIDGE[0]))
        if not tile.contains(sh.Point(start)):
            return
        if not plain:
            self.join(m, shore, far, ahead)
            return
        near = [(np.linalg.norm(w["at"] - start, axis=1), w) for w in self.ways if w["fast"]]
        near = max((w["high"][d.argmin()] for d, w in near if d.min() < 20), default=f.SHORE_TOP)
        n, k = np.array([-ahead[1], ahead[0]]), f.TALL / f.SCALE
        t = np.linspace(0, 1, 9)
        soft = t * t * (3 - 2 * t)
        middle = np.vstack([start + (shore - start) * t[:, None], far])
        half = np.append(13 + (f.BRIDGE_HALF * f.SCALE - 13) * soft, f.BRIDGE_HALF * f.SCALE)
        z = np.append(near + (f.SHORE_TOP - near) * soft + .3 * k, f.BRIDGE_TOP)
        left, right = middle + n * half[:, None], middle - n * half[:, None]
        a, b = np.column_stack([left, z]), np.column_stack([right, z])
        m.tri(np.stack([a[:-1], b[:-1], b[1:], a[:-1], b[1:], a[1:]], 1), PAVED)
        a, b = (np.column_stack([middle + n * v, z + 1.2 * k])[5:] for v in (1.6, -1.6))
        m.tri(np.stack([a[:-1], b[:-1], b[1:], a[:-1], b[1:], a[1:]], 1), "fff0cf")
        for edge in (left, right):
            m.fence(edge, z - 5 * k, z + 2 * k, SIDE)

    def join(self, m, shore, far, ahead):
        """From where I-80's upper deck ends at the shore to the bridge at its slim width."""
        n, k = np.array([-ahead[1], ahead[0]]), f.TALL / f.SCALE
        ends = []
        for w in self.ways:
            t = (w["at"] - shore) @ ahead
            for i in np.flatnonzero((t[:-1] <= 0) != (t[1:] <= 0)):
                if w["fast"] and np.linalg.norm(w["at"][i] - shore) < 80:
                    ends.append((w["high"][i], (w["at"][i] - shore) @ n, w["wide"] / 2))
        top, off, half = max(ends)
        t = np.linspace(0, 1, 25)
        soft = t * t * (3 - 2 * t)
        middle = shore - ahead * 8 + (far - shore + ahead * 8) * t[:, None] + n * (off * (1 - soft))[:, None]
        half = half + (f.BRIDGE_HALF * f.SCALE * f.BRIDGE_SLIM - half) * soft
        z = top + .3 * k + (f.BRIDGE_TOP - top - .3 * k) * t
        left, right = middle + n * half[:, None], middle - n * half[:, None]
        a, b = np.column_stack([left, z]), np.column_stack([right, z])
        m.tri(np.stack([a[:-1], b[:-1], b[1:], a[:-1], b[1:], a[1:]], 1), PAVED)
        a, b = (np.column_stack([middle + n * v, z + .15 * k]) for v in (.4, -.4))
        m.tri(np.stack([a[:-1], b[:-1], b[1:], a[:-1], b[1:], a[1:]], 1), "fff0cf")
        for edge in (left, right):
            m.fence(edge, z - 5 * k, z + 1.2 * k, SIDE)
        for i in range(3, 24, 5):
            for v in (-.55, .55):
                m.walls(sh.Point(middle[i] + n * half[i] * v).buffer(1.6, quad_segs=2), 0, z[i] - 4 * k, SIDE)

    def draw(self, m, tile, streets, plain=False):
        k = f.TALL / f.SCALE
        sh.prepare(streets)
        shore, far = (np.array(p) * f.SCALE for p in (f.SHORE, f.BRIDGE[0]))
        ahead = (far - shore) / np.linalg.norm(far - shore)
        self.widen(m, tile, ahead, plain)
        for w in self.ways:
            if not w["area"].intersects(tile):
                continue
            middle = (w["at"][:-1] + w["at"][1:]) / 2
            # The bridge has its own deck.
            here = sh.contains_xy(tile, *middle.T) & ~(((middle - shore) @ ahead > 0) & (np.linalg.norm(middle - shore, axis=1) < 1500))
            if not here.any():
                continue
            left, right = w["at"] + w["side"] * w["wide"] / 2, w["at"] - w["side"] * w["wide"] / 2
            top = w["high"] + .25 * k
            a, b = np.column_stack([left, top]), np.column_stack([right, top])
            quads = np.stack([a[:-1], b[:-1], b[1:], a[:-1], b[1:], a[1:]], 1)
            m.tri(quads[here], DECK)
            up = (w["high"] - w["low"]) / k
            for edge in (left, right):
                shown = here & ~(self.covered(w, edge, w["z"])[:-1] & self.covered(w, edge, w["z"])[1:])
                for i in np.flatnonzero(shown):
                    deep = min(2.0, max(up[i], .3))
                    wall = 0 if plain else min(.9, max(up[i], up[i + 1]))
                    m.fence(edge[i:i+2], top[i:i+2] - deep * k, top[i:i+2] + wall * k, SIDE)
            if plain:
                continue
            for lane in range(1, w["lanes"]):
                off = (lane - w["lanes"] / 2) * 3.65
                for i in np.flatnonzero(here)[::2]:
                    p, q = w["at"][i], w["at"][i + 1]
                    q = p + (q - p) * .6
                    n = w["side"][i]
                    row = [p + n * (off - .16), q + n * (off - .16), q + n * (off + .16), p + n * (off + .16)]
                    z = [top[i] + .12 * k, top[i] * .4 + top[i + 1] * .6 + .12 * k]
                    c = [(*row[0], z[0]), (*row[1], z[1]), (*row[2], z[1]), (*row[3], z[0])]
                    m.tri([c[0], c[1], c[2], c[0], c[2], c[3]], WHITE)
            for i in np.flatnonzero(here)[2::5]:
                if up[i] < 4.5:
                    continue
                for off in ((0,) if w["wide"] < 9 else (-w["wide"] / 3.4, w["wide"] / 3.4)):
                    p = w["at"][i] + w["side"][i] * off
                    if not streets.contains(sh.Point(p)):
                        m.walls(sh.Point(p).buffer(.95, quad_segs=2), w["low"][i], top[i] - 1.5 * k, SIDE)
