"""Raised roads: a deck of the mapped lanes at the height the laser scan gives, with barriers, lane lines and columns."""
import math
from collections import defaultdict
import numpy as np, shapely as sh
from scipy import ndimage as nd
import frame as f

GAP = 8.5  # from the Bay Bridge's upper road to the lower one
DECK, PAVED, WHITE, SIDE = "a6b3bb", "3e6074", "f2f2ee", "bbcbd0"
CONCRETE, STEEL = "c9c8bf", "a3b2ba"
STEP = 6
BLOCK = 122  # the concrete block where the Bay Bridge leaves the hill, in metres past f.SHORE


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
        self.shore, far = (np.array(p) * f.SCALE for p in (f.SHORE, f.BRIDGE[0]))
        self.long = np.linalg.norm(far - self.shore)
        self.ahead = (far - self.shore) / self.long
        if grid.area == "sf":
            self.approach(grid)
        self.tree = sh.STRtree([w["area"] for w in self.ways])

    def along(self, points):
        """How far along the way from the hill to the bridge's first pier, and how far to its left, in metres."""
        off = np.asarray(points) - self.shore
        return off @ self.ahead, off @ [-self.ahead[1], self.ahead[0]]

    def approach(self, grid):
        """The Bay Bridge's two roads from the hill to its first pier, in place of the mapped ones. The scan has the upper
        one's height. They ease from their mapped line to the map's bridge, and rise evenly to it."""
        found, kept = [], []
        for w in self.ways:
            t, off = self.along(w["at"])
            on = (t > 0) & (t < self.long) & (abs(off) < 25)
            five = w["fast"] and w["lanes"] == 5 and on.sum() > 3
            if five and w["layer"] > 1:
                found.append(np.column_stack([t, off, w["z"], w["high"]])[on])
            if not five or len(w["at"]) < 100 and w["layer"] > 1:
                kept.append(w)
        t, off, z, high = (lambda a: a[a[:, 0].argsort()])(np.concatenate(found)).T
        rise = [0, self.long], [high[0], f.PIER_TOP]
        for w in kept:
            if w["fast"] and w["lanes"] == 5:
                there, aside = self.along(w["at"])
                on = (there > 0) & (there < self.long) & (abs(aside) < 25)
                w["high"][on] = np.interp(there[on], *rise)
        self.ways = kept
        side = np.array([-self.ahead[1], self.ahead[0]])
        for low, start in ((0, BLOCK), (GAP, 40)):
            there = np.linspace(start, self.long, round((self.long - start) / STEP) + 1)
            s = np.clip((there - .4 * self.long) / (.6 * self.long), 0, 1)
            aside = np.interp(there, t, nd.gaussian_filter1d(off, 3, mode="nearest")) * (1 - s * s * (3 - 2 * s))
            at = self.shore + self.ahead * there[:, None] + side * aside[:, None]
            line = sh.LineString(at)
            ground, base = grid.ground(*at.T), grid.base(*at.T)
            self.ways.append(dict(
                line=line, at=at, lanes=5, fast=True, wide=20.9, layer=1 if low else 2, side=np.tile(side, (len(at), 1)),
                z=np.interp(there, t, z) - low, high=np.interp(there, *rise) - low * f.TALL / f.SCALE, ground=ground, base=base,
                low=f.stand(*at.T, ground, base), area=line.buffer(10.45, cap_style="flat"), truss=there))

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

    def widen(self, m, tile, ahead):
        """The last stretch of I-80 from afar, as wide as the map's bridge at its end."""
        start, shore, far = (np.array(p) * f.SCALE for p in (f.WIDENS, f.SHORE, f.BRIDGE[0]))
        if not tile.contains(sh.Point(start)):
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

    def truss(self, m, tile):
        """What holds the two roads up from the hill to the bridge's first pier: a concrete block, then a steel truss and
        the support under its middle."""
        upper = next(w for w in self.ways if "truss" in w and w["layer"] == 2)
        k = f.TALL / f.SCALE
        if not tile.contains(sh.Point(upper["at"][0])):
            return
        side, wide = upper["side"][0], 10.4

        def at(t, off, z):
            return (*(np.array([np.interp(t, upper["truss"], v) for v in upper["at"].T]) + side * off), z)

        def top(t):
            return np.interp(t, upper["truss"], upper["high"])

        def under(t):
            return top(t) - (GAP + 1.4) * k

        def ground(t):
            return np.interp(t, upper["truss"], upper["low"])

        def bar(a, b, thick, color=STEEL):
            """A square bar between two points, each with its height."""
            real = np.array([1, 1, 1 / k])
            a, b = np.array(a) * real, np.array(b) * real
            d = (b - a) / np.linalg.norm(b - a)
            u = np.cross(d, [0, 0, 1] if abs(d[2]) < .9 else [*self.ahead, 0])
            u /= np.linalg.norm(u)
            v = np.cross(d, u)
            ring = [(u + v) * thick / 2, (v - u) * thick / 2, (-u - v) * thick / 2, (u - v) * thick / 2]
            for p, q in zip(ring, ring[1:] + ring[:1]):
                c = np.array([a + p, a + q, b + q, b + p]) / real
                m.tri(np.array([c[[0, 1, 2]], c[[0, 2, 3]]]), color)

        end = BLOCK + 34
        block = sh.Polygon([at(t, off, 0)[:2] for t, off in ((BLOCK, -12.5), (end, -12.5), (end, 12.5), (BLOCK, 12.5))])
        m.walls(block, ground(end) - 3 * k, top(BLOCK) - .4 * k, CONCRETE)
        count = 26
        ts = np.linspace(end, self.long, count + 1)
        for off in (-wide, wide):
            high, low = ([at(t, off, z(t)) for t in ts] for z in (lambda t: top(t) - .6 * k, under))
            for i in range(count):
                bar(high[i], high[i + 1], 1)
                bar(low[i], low[i + 1], 1)
                bar(*((low[i], high[i + 1]) if i % 2 else (high[i], low[i + 1])), .7)
                bar(low[i], high[i], .5)
        for t in ts:
            bar(at(t, -wide, under(t)), at(t, wide, under(t)), .8)
        # Four braced legs hold up its middle.
        legs = ts[count // 2 - 1], ts[count // 2 + 1]
        feet, heads = ({(t, s): at(t, s * w, z(t)) for t in legs for s in (-1, 1)} for w, z in ((wide * 1.15, ground), (wide, under)))
        for leg, foot in feet.items():
            m.walls(sh.Point(foot[:2]).buffer(2.4, quad_segs=1), foot[2] - k, foot[2] + 2.2 * k, CONCRETE)
            bar(foot, heads[leg], 1.7)
        for a, b in ((0, 1), (2, 3), (0, 2), (1, 3)):
            a, b = list(feet)[a], list(feet)[b]
            bar(feet[a], heads[b], .9)
            bar(feet[b], heads[a], .9)

    def draw(self, m, tile, streets, plain=False):
        k = f.TALL / f.SCALE
        sh.prepare(streets)
        if plain:
            self.widen(m, tile, self.ahead)
        elif any("truss" in w for w in self.ways):
            self.truss(m, tile)
        for w in self.ways:
            if not w["area"].intersects(tile):
                continue
            middle = (w["at"][:-1] + w["at"][1:]) / 2
            here = sh.contains_xy(tile, *middle.T)
            if plain:  # the wide road is there
                here &= ~((self.along(middle)[0] > 0) & (np.linalg.norm(middle - self.shore, axis=1) < 1500))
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
                if up[i] < 4.5 or "truss" in w and (w["layer"] == 1 or w["truss"][i] > BLOCK):
                    continue
                for off in ((0,) if w["wide"] < 9 else (-w["wide"] / 3.4, w["wide"] / 3.4)):
                    p = w["at"][i] + w["side"][i] * off
                    if not streets.contains(sh.Point(p)):
                        m.walls(sh.Point(p).buffer(.95, quad_segs=2), w["low"][i], top[i] - 1.5 * k, SIDE)
