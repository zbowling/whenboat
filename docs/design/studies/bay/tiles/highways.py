"""Raised roads: a deck of the mapped lanes at the height the laser scan gives, with barriers, lane lines and columns."""
import math
from collections import defaultdict
import numpy as np, shapely as sh
from scipy import ndimage as nd
import frame as f, yerba

GAP = 8.5  # from the Bay Bridge's upper road to the lower one
DECK, WHITE, SIDE = "87929a", "f2f2ee", "bbcbd0"
STEP = 6
NEXT = 6  # the widest gap that is closed between two decks side by side


def number(text, otherwise):
    try:
        return int(str(text).split(";")[0])
    except ValueError:
        return otherwise


def raised(tags):
    if tags.get("name") in f.CROSSINGS:
        return False
    return tags.get("bridge", "no") != "no" and tags.get("highway", "").startswith(("motorway", "trunk", "primary", "secondary", "busway"))


class Highways:
    def __init__(self, ways, grid):
        """`ways`: tags and points in real metres. All the raised ones share their joints' heights."""
        self.ways = []
        for tags, points in ways:
            line = sh.LineString(points)
            if line.length < 3:
                continue
            # The Bay Bridge comes down to here as bridge.py draws it.
            if grid.area == "ok" and tags["highway"] == "motorway" and np.min(points, 0)[0] < f.LANDING * f.SCALE:
                continue
            fast = tags["highway"].startswith("motorway")
            lanes = max(1, number(tags.get("lanes"), 2))
            n = max(2, math.ceil(line.length / STEP) + 1)
            at = np.array([line.interpolate(t, normalized=True).coords[0] for t in np.linspace(0, 1, n)])
            wide = lanes * 3.65 + (2.6 if fast else 4.5)
            if "railway" in tags:
                lanes, wide = 1, 4.8
            if tags["highway"] in ("footway", "cycleway", "path", "service"):
                lanes, wide = 1, 5 if tags["highway"] == "service" else 3.4
            self.ways.append(dict(line=line, at=at, lanes=lanes, fast=fast, wide=wide,
                                  layer=number(tags.get("layer"), 1), ends=(points[0], points[-1]), bus=tags["highway"] == "busway",
                                  joins=tags.get("joins", (False, False))))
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
                # A lone end meets a street on the ground, or a bus station's upper floor.
                ends.append(found[0][1] if len(found) == 1 and not w["bus"] or not seen else float(np.mean(seen)))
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
            w["high"] = f.stand(*w["at"].T, base) + (w["z"] - base) * f.TALL / f.SCALE
            # Hills and what is dug into them are drawn steeper than decks rise, so a deck that ends on the ground is brought to it.
            off = [(w["low"][i] + rise * f.TALL / f.SCALE - w["high"][i]) * np.clip((4 - rise) / 3, 0, 1)
                   for i in (0, -1) for rise in (w["z"][i] - w["ground"][i],)]
            w["high"] = np.maximum(w["high"] + np.linspace(*off, len(w["high"])), w["low"])
            w["area"] = w["line"].buffer(w["wide"] / 2, cap_style="flat")
        self.shore, far = (np.array(p) * f.SCALE for p in (f.SHORE, f.BRIDGE[0]))
        self.long = np.linalg.norm(far - self.shore)
        self.ahead = (far - self.shore) / self.long
        if grid.area == "sf":
            self.approach(grid)
        if grid.area == "ti":
            for w in self.ways:
                yerba.ramp(w)
        self.tree = sh.STRtree([w["area"] for w in self.ways])

    def along(self, points):
        """How far along the way from the hill to the bridge's first pier, and how far to its left, in metres."""
        off = np.asarray(points) - self.shore
        return off @ self.ahead, off @ [-self.ahead[1], self.ahead[0]]

    def approach(self, grid):
        """The Bay Bridge's two roads on the hill, in place of the mapped ones, up to where bridge.py takes over. The scan
        has the upper one's height, and it rises evenly from there to the first pier."""
        found, kept = [], []
        for w in self.ways:
            t, off = self.along(w["at"])
            on = (t > 0) & (t < self.long) & (abs(off) < 25)
            five = w["fast"] and w["lanes"] == 5 and on.sum() > 3
            if five and w["layer"] > 1:
                found.append(np.column_stack([t, off, w["z"], w["high"]])[on])
            if not five or len(w["at"]) < 100 and w["layer"] > 1:
                kept.append(w)
        if not found:
            return
        t, off, z, high = (lambda a: a[a[:, 0].argsort()])(np.concatenate(found)).T
        rise = [0, self.long], [high[0], f.PIER_TOP]
        for w in kept:
            if w["fast"] and w["lanes"] == 5:
                there, aside = self.along(w["at"])
                on = (there > 0) & (there < self.long) & (abs(aside) < 25)
                w["high"][on] = np.interp(there[on], *rise)
        self.ways = kept
        side = np.array([-self.ahead[1], self.ahead[0]])
        for low, start in ((0, 0), (GAP, 40)):
            there = np.linspace(start, f.BLOCK, round((f.BLOCK - start) / STEP) + 1)
            s = np.clip((there - .4 * self.long) / (.6 * self.long), 0, 1)
            aside = np.interp(there, t, nd.gaussian_filter1d(off, 3, mode="nearest")) * (1 - s * s * (3 - 2 * s))
            at = self.shore + self.ahead * there[:, None] + side * aside[:, None]
            line = sh.LineString(at)
            ground, base = grid.ground(*at.T), grid.base(*at.T)
            self.ways.append(dict(
                line=line, at=at, lanes=5, fast=True, wide=20.9, layer=1 if low else 2, side=np.tile(side, (len(at), 1)),
                z=np.interp(there, t, z) - low, high=np.interp(there, *rise) - low * f.TALL / f.SCALE, ground=ground, base=base,
                low=f.stand(*at.T, ground, base), area=line.buffer(10.45, cap_style="flat"), bay=True))

    def beside(self, w, edge, out):
        """How far from each point of an edge another deck lies at the same height, up to `NEXT` metres outward. The gap is
        closed, and there is no barrier between the two."""
        found = np.full(len(edge), np.inf)
        for i in self.tree.query(w["area"].buffer(NEXT)):
            o = self.ways[i]
            if o is w:
                continue
            nearest = np.linalg.norm(edge[:, None] - o["at"][None], axis=2).argmin(1)
            level = abs(o["z"][nearest] - w["z"]) < 2.5
            for off in np.arange(0, NEXT + .1, .75):
                hit = level & sh.contains_xy(o["area"], *(edge + out * (off + .4)).T)
                found[hit] = np.minimum(found[hit], off)
        return found

    def raised(self, tile, slit=7, least=3):
        """The decks more than `least` metres above the ground, with the gaps up to twice `slit` metres wide between them."""
        out = [sh.Point()]
        for w in self.ways:
            if w["area"].intersects(tile):
                on = w["high"] - w["low"] > least * f.TALL / f.SCALE
                for i in np.flatnonzero(on[:-1] & on[1:]):
                    out.append(sh.LineString(w["at"][i:i+2]).buffer(w["wide"] / 2, cap_style="flat"))
        return sh.union_all(out).buffer(slit).buffer(-slit)

    def fit(self, b):
        """A building below a deck, whose height in the scan is the deck's, made to fit under it, or cut off beside it."""
        q = b["outline"]
        over = [self.ways[n] for n in self.tree.query(q, "intersects")]
        over = [w for w in over if not w.get("bay")]
        if not over:
            return b
        share = sh.union_all([w["area"] for w in over]).intersection(q).area / q.area
        room = []
        for w in over:
            on = sh.contains_xy(q.buffer(4), *w["at"].T)
            room += list((w["high"] - w["low"])[on] * f.SCALE / f.TALL)
        if share < .05 or not room or b["top"] < min(room) - 1.2:
            return b
        if share > .5:
            top = min(room) - 1.8
            roof = max(b["parts"], key=lambda p: p[0].area)[3] if b["kind"] == "flat" else b["roof"]
            return dict(b, kind="flat", parts=[(q, 0., top, roof)], top=top) if top > 2.4 else None
        if b["kind"] != "flat":
            return b
        decks = sh.union_all([w["area"].buffer(1) for w in over])
        parts = [(c, *p[1:]) for p in b["parts"] for c in sh.get_parts(p[0].difference(decks)) if c.geom_type == "Polygon" and c.area > 12]
        rest = max(sh.get_parts(q.difference(decks)), key=lambda c: c.area)
        return dict(b, parts=parts, outline=rest, top=max(p[2] for p in parts)) if parts and rest.area > 12 else None

    def ramps(self, tile):
        """The ends of the decks, where they take the place of the ground."""
        out = [sh.Point()]
        for w in self.ways:
            if w["area"].intersects(tile):
                on = w["high"] - w["low"] < 1.6 * f.TALL / f.SCALE
                for i in np.flatnonzero(on[:-1] & on[1:]):
                    out.append(sh.LineString(w["at"][i:i+2]).buffer(w["wide"] / 2, cap_style="flat"))
        return sh.union_all(out).buffer(.3, join_style="mitre").buffer(-.3, join_style="mitre")

    def draw(self, m, tile, streets, plain=False):
        k = f.TALL / f.SCALE
        sh.prepare(streets)
        for w in self.ways:
            if not w["area"].intersects(tile):
                continue
            middle = (w["at"][:-1] + w["at"][1:]) / 2
            here = sh.contains_xy(tile, *middle.T)
            if not here.any():
                continue
            left, right = w["at"] + w["side"] * w["wide"] / 2, w["at"] - w["side"] * w["wide"] / 2
            next_ = [self.beside(w, edge, w["side"] * way) for edge, way in ((left, 1), (right, -1))]
            gaps = [np.where(np.isfinite(g) & (g > 0), g / 2 + .3, 0)[:, None] for g in next_]
            left, right = left + w["side"] * gaps[0], right - w["side"] * gaps[1]
            top = w["high"] + .25 * k
            # The road beside the end of a deck slopes a little, so the deck goes on over the seam.
            for n, m_ in ((0, 1), (-1, -2)):
                if w["high"][n] - w["low"][n] < k:
                    on = (w["at"][n] - w["at"][m_]) / np.linalg.norm(w["at"][n] - w["at"][m_]) * 2.5
                    left[n], right[n] = left[n] + on, right[n] + on
            a, b = np.column_stack([left, top]), np.column_stack([right, top])
            quads = np.stack([a[:-1], b[:-1], b[1:], a[:-1], b[1:], a[1:]], 1)
            m.tri(quads[here], DECK)
            up = (w["high"] - w["low"]) / k
            for edge, gap in zip((left, right), next_):
                shown = here & ~(np.isfinite(gap[:-1]) & np.isfinite(gap[1:]))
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
                if up[i] < 4.5 or w["layer"] == 1 and "bay" in w:
                    continue
                for off in ((0,) if w["wide"] < 9 else (-w["wide"] / 3.4, w["wide"] / 3.4)):
                    p = w["at"][i] + w["side"][i] * off
                    if not streets.contains(sh.Point(p)):
                        m.walls(sh.Point(p).buffer(.95, quad_segs=2), w["low"][i], top[i] - 1.5 * k, SIDE)
