"""Where streets meet: which corners the signals and stop signs stand on, where the stop lines and crosswalks lie, and where
the lane lines end. It reads OpenStreetMap's streets and the signals, stops and crossings on them, then seen/corners.json,
which has what photos show at a corner and wins where the two differ.

An arm is one street as it leaves a corner. `d` points out along it and `n` to its left, so a driver who comes in along
the arm has the right curb on the side of `n`."""
import json, math
from collections import defaultdict
from pathlib import Path
import numpy as np, shapely as sh
import frame as f

SEEN = Path(__file__).parent / "seen/corners.json"
NEAR, SPLIT = 12, 30    # metres between two crossings of the same corner, and of one with a divided street
REACH = 60              # metres from a stop sign or a signal to its corner
OUT = 15                # metres out where an arm's direction is taken
SAME = math.radians(30)
STRAIGHT = math.radians(150)
CURB = .9               # metres from the curb to a pole
KINDS = "living_street", "service", "unclassified", "residential", "tertiary_link", "tertiary", "secondary_link", "secondary", "primary_link", "primary", "trunk_link", "trunk"
PLAIN = "unmarked", "no", "informal"


def left(d):
    return np.array([-d[1], d[0]])


def unit(v):
    return v / (math.hypot(*v) or 1)


def marked(tags):
    """Whether a mapped crossing has paint: yes, no, or None when the map doesn't say."""
    paint, kind = tags.get("crossing:markings"), tags.get("crossing")
    if paint:
        return paint != "no"
    return None if kind is None else kind not in PLAIN


class Arm:
    def __init__(self, d, low, high, enters, middle, name, rank):
        self.d, self.n, self.low, self.high, self.enters, self.middle, self.names, self.rank = d, left(d), low, high, enters, middle, {name}, rank
        self.stop = self.signal = False
        self.painted = False

    def angle(self):
        return math.atan2(self.d[1], self.d[0])

    def add(self, other):
        """The other half of a divided street."""
        enters = [a.middle for a in (self, other) if a.enters]
        if enters:
            # What comes in keeps to the right of what goes out.
            self.middle = max([min(enters), *(a.high for a in (self, other) if not a.enters and a.high < max(self.high, other.high))])
        self.low, self.high, self.enters = min(self.low, other.low), max(self.high, other.high), self.enters or other.enters
        self.names |= other.names
        self.rank = max(self.rank, other.rank)


class Corner:
    def __init__(self, at, arms):
        self.at, self.control = at, "none"
        self.arms = []
        for a in arms:
            twin = next((b for b in self.arms if a.d @ b.d > math.cos(SAME)), None)
            if twin:
                twin.add(a)
            else:
                self.arms.append(a)
        self.arms.sort(key=Arm.angle)
        self.points = [self.meet(a, self.arms[(k + 1) % len(self.arms)]) for k, a in enumerate(self.arms)]

    def meet(self, a, b, out=CURB):
        """Where the left curb of an arm meets the right curb of the next one around."""
        turn = (b.angle() - a.angle()) % math.tau
        if turn > STRAIGHT or len(self.arms) < 2:
            # A street that goes on: across from the middle of the corner.
            return self.at + a.n * (a.high + out)
        return self.at + np.linalg.solve(np.array([a.n, b.n]), [a.high + out, b.low - out])

    def mouth(self, k):
        """How far out along an arm its curbs are straight."""
        a = self.arms[k]
        return max([0, *((p - self.at) @ a.d for p in (self.points[k], self.points[k - 1]))])

    def signals(self):
        """A place, and the way its driver goes, for each arm that traffic comes in on."""
        for k, a in enumerate(self.arms):
            if a.signal and a.enters:
                b = self.arms[(k + 1) % len(self.arms)]
                turn = (b.angle() - a.angle()) % math.tau
                if turn > STRAIGHT or len(self.arms) < 3:
                    p = self.at + a.n * (a.high + CURB) - a.d * max(3, self.mouth(k))
                else:
                    p = self.points[(k + 1) % len(self.arms)]
                yield p, -a.d, a.high - a.middle

    def stops(self):
        """A place, and the way its driver goes, for each stop sign."""
        for k, a in enumerate(self.arms):
            if a.stop and a.enters:
                yield self.at + a.d * (self.mouth(k) + 1.2) + a.n * (a.high + CURB), -a.d

    def lines(self, walks):
        """Where to stop, as two ends across the arm's incoming half."""
        for k, a in enumerate(self.arms):
            if a.enters and (a.stop or a.signal):
                out = self.mouth(k) + 1
                for w in walks:
                    p = np.asarray(w.coords) - self.at
                    if (p.mean(0) @ a.d) > 0 and abs(p.mean(0) @ a.n - (a.low + a.high) / 2) < (a.high - a.low) / 2 and (p @ a.d).max() < out + 14:
                        out = max(out, (p @ a.d).max() + 2.6)
                yield self.at + a.d * out + a.n * (a.middle + .3), self.at + a.d * out + a.n * (a.high - .4)

    def walk(self, k):
        """A crosswalk over an arm, from curb to curb."""
        a = self.arms[k]
        p = self.at + a.d * (self.mouth(k) + 1.2)
        return sh.LineString([p + a.n * a.low, p + a.n * a.high])

    def zone(self):
        """The middle of the corner, where no lane line goes."""
        p = [self.at + a.d * (self.mouth(k) + 1) + a.n * s for k, a in enumerate(self.arms) for s in (a.low, a.high)]
        return sh.MultiPoint(p).convex_hull

    def bearing(self, a):
        return math.degrees(math.atan2(a.d[0], a.d[1])) % 360


class Net:
    """The streets as lines between the places where they meet."""

    def __init__(self, ways):
        """`ways`: points in metres, width, kind, one way (1, -1 or 0), name."""
        self.at, self.known, self.next = [], {}, defaultdict(list)
        for p, *rest in ways:
            nodes = [self.node(q) for q in p]
            for a, b in zip(nodes, nodes[1:]):
                if a != b:
                    self.next[a].append((b, *rest))
                    self.next[b].append((a, rest[0], rest[1], -rest[2], rest[3]))
        self.at = np.array(self.at).reshape(-1, 2)
        self.degree = {n: sum(e[2] != "service" for e in out) for n, out in self.next.items()}

    def node(self, p):
        key = tuple(np.round(p, 1))
        if key not in self.known:
            self.known[key] = len(self.at)
            self.at.append(p)
        return self.known[key]

    def find(self, p):
        return self.known.get(tuple(np.round(p, 1)))

    def go(self, start, edge, far, ends):
        """Follows a street from a node until `ends` says stop: the nodes on the way, and the metres."""
        path, long, last, seen = [start], 0, edge, {start}
        while True:
            here = last[0]
            long += math.dist(self.at[path[-1]], self.at[here])
            path.append(here)
            if here in seen or ends(here) or long > far:
                return path, long, last
            seen.add(here)
            on = [e for e in self.next[here] if e[0] != path[-2] and (e[2] != "service" or edge[2] == "service")]
            if len(on) != 1:
                return path, long, last
            last = on[0]

    def out(self, path, metres):
        """The point some metres along a path."""
        line = sh.LineString(self.at[path])
        return np.array(line.interpolate(min(metres, line.length)).coords[0])


def find(ways, controls, crossings, seen=None):
    """The corners with their arms, signals and stops, and every crosswalk as a line. `controls`: a place in metres and its tags.
    `crossings`: a line and its tags."""
    net = Net(ways)
    major = {n for n, k in net.degree.items() if k > 2}
    of = {n: n for n in major}

    def root(n):
        while of[n] != n:
            of[n] = of[of[n]]
            n = of[n]
        return n
    links = {n: [(e, *net.go(n, e, 400, major.__contains__)) for e in net.next[n] if e[2] != "service"] for n in major}
    split = {n: any(e[3] for e in net.next[n]) for n in major}
    for n, out in links.items():
        for e, path, long, _ in out:
            if path[-1] in major and long < (SPLIT if split[n] and split[path[-1]] else NEAR):
                of[root(n)] = root(path[-1])
    groups = defaultdict(list)
    for n in major:
        groups[root(n)].append(n)
    corners, home = [], {}

    def add(nodes, out):
        at = net.at[nodes].mean(0)
        arms = []
        for n, e, path, long in out:
            here = net.at[n]
            d = unit(net.out(path, OUT) - here)
            side = (net.out(path, OUT) - at) @ left(d)
            _, wide, kind, way, name = e
            arms.append(Arm(d, side - wide / 2, side + wide / 2, way <= 0, side - (wide / 2 if way else 0), name, KINDS.index(kind) if kind in KINDS else 0))
        corners.append(Corner(at, arms))
        for n in nodes:
            home[n] = len(corners) - 1
    for name, nodes in groups.items():
        inside = set(nodes)
        out = [(n, e, path, long) for n in nodes for e, path, long, _ in links[n] if path[-1] not in inside or long > SPLIT]
        if len(out) > 1:
            add(nodes, out)

    def nearest(n, forward):
        """The corner a sign at a node is for, and the arm it stands on."""
        best = None
        for e in net.next[n]:
            # Along the way as mapped is forward.
            if forward is not None and e[5] != forward:
                continue
            path, long, last = net.go(n, e, REACH, lambda k: k in home)
            if path[-1] in home and (best is None or long < best[0]):
                back = unit(net.at[path[-2]] - net.at[path[-1]])
                best = long, home[path[-1]], back
        return best
    # Which way each piece of street was drawn.
    for n in list(net.next):
        net.next[n] = [(*e, None) for e in net.next[n]]
    for p, *_ in ways:
        nodes = [net.find(q) for q in p]
        for a, b in zip(nodes, nodes[1:]):
            net.next[a] = [(*e[:5], True) if e[0] == b else e for e in net.next[a]]
            net.next[b] = [(*e[:5], False) if e[0] == a else e for e in net.next[b]]

    def arm(corner, d):
        return max(corner.arms, key=lambda a: a.d @ d)

    def halt(corner, tags):
        """Signs on a corner's own node: on every arm, or on all but the biggest street."""
        big = max(corner.arms, key=lambda a: (a.rank, a.high - a.low))
        for a in corner.arms:
            a.stop |= tags.get("stop") == "all" or not (a.names & big.names - {""}) and a is not big
    walks, plain = [], []
    for p, tags in controls:
        n = net.find(p)
        kind = tags["highway"]
        if n is None or all(e[2].startswith("motorway") for e in net.next[n]):
            continue
        if kind == "crossing":
            on = [e for e in net.next[n] if e[2] != "service"]
            if on:
                d = unit(net.at[on[0][0]] - net.at[n])
                half = left(d) * on[0][1] / 2
                (walks if marked(tags) else plain).append(sh.LineString([net.at[n] - half, net.at[n] + half]))
            continue
        toward = tags.get("direction") or tags.get("traffic_signals:direction")
        if n in home:
            corner, spot = corners[home[n]], None
        else:
            found = nearest(n, {"forward": True, "backward": False}.get(toward))
            if found is None or toward is None and found[0] > 35:
                if kind == "traffic_signals" and len(net.next[n]) == 2:
                    # A signal for people on foot, between corners.
                    add([n], [(n, e[:5], [n, e[0]], 0) for e in net.next[n]])
                    corners[-1].control = "signals"
                continue
            corner, spot = corners[found[1]], found[2]
        if kind == "traffic_signals":
            corner.control = "signals"
        elif spot is None or tags.get("stop") == "all":
            halt(corner, tags)
        else:
            arm(corner, spot).stop = True
    for line, tags in crossings:
        (plain if marked(tags) is False else walks).append(line)
    # Photos.
    tree = sh.STRtree(sh.points([c.at for c in corners])) if corners else None
    for q in seen if seen is not None else json.loads(SEEN.read_text()) if SEEN.exists() else ():
        p = np.array(f.table(*q["at"]))
        k = tree.query_nearest(sh.Point(p), max_distance=15) if tree else ()
        if not len(k):
            continue
        corner = corners[k[0]]

        def those(bearings):
            for v in bearings:
                a = arm(corner, np.array([math.sin(math.radians(v)), math.cos(math.radians(v))]))
                if a.d @ np.array([math.sin(math.radians(v)), math.cos(math.radians(v))]) > math.cos(SAME):
                    yield a
        if "control" in q:
            corner.control = "signals" if q["control"] == "signals" else "none"
            for a in corner.arms:
                a.stop = q["control"] == "all-way stop"
        if "stops" in q and corner.control != "signals":
            # Without `control`, a photo shows only the signs it lists.
            for a in corner.arms:
                a.stop &= "control" not in q
            for a in those(q["stops"]):
                a.stop = True
        for a in those(q.get("crossings", ())):
            a.painted = True
    old = sh.STRtree(walks)
    bare = sh.STRtree(plain)
    fresh = []
    for c in corners:
        for k, a in enumerate(c.arms):
            if c.control == "signals":
                a.signal, a.stop = True, False
            line = c.walk(k)
            around = line.buffer(7, cap_style="flat")
            here = [n for n in old.query(around, "intersects") if around.contains(walks[n].centroid)]
            # A corner with signals has crosswalks, unless the map says that one has no paint.
            if not here and (a.painted or c.control == "signals" and len(c.arms) > 2 and not any(around.contains(plain[n].centroid) for n in bare.query(around, "intersects"))):
                # Where streets meet at odd angles the mapped crosswalks stand elsewhere on the arm.
                middle = c.at + a.n * (a.low + a.high) / 2
                over = sh.LineString([middle, middle + a.d * (c.mouth(k) + 15)])
                if not len(old.query(over, "crosses")) and not len(old.query(line.buffer(2), "intersects")) and all(line.distance(w) > 2 for w in fresh):
                    fresh.append(line)
    # One crossing is often mapped twice, as a line and as a point on the street.
    kept = sorted(walks + fresh, key=lambda w: -w.length)
    tree, drop = sh.STRtree(kept), set()
    for n, w in enumerate(kept):
        if n not in drop:
            drop.update(m for m in tree.query(w.buffer(3), "intersects") if m > n and w.distance(kept[m].centroid) < 3 and along(w, kept[m]))
    return corners, [w for n, w in enumerate(kept) if n not in drop]


def along(a, b):
    """Whether two lines run the same way."""
    u, v = (unit(np.subtract(q.coords[-1], q.coords[0])) for q in (a, b))
    return abs(u @ v) > .8


def ashore(p, middle, road):
    """The nearest place for a pole off the road, or None. A corner may be rounder or wider than its two streets say, so
    it goes out from the middle first, and then to the closest curb."""
    out = unit(p - middle)
    for step in np.arange(0, 7, .5):
        if not road.contains(sh.Point(p + out * step)):
            return p + out * step
    edge = road.boundary
    q = np.array(edge.interpolate(edge.project(sh.Point(p))).coords[0])
    q += unit(q - p) * .6
    return None if math.dist(p, q) > 12 or road.contains(sh.Point(q)) else q


def turned(boxes, at, foot, facing, k):
    """Boxes (middle to the right and ahead, width, depth, foot, top, color) as triangles, for a driver who goes `facing`."""
    r = -left(facing)
    for x, y, w, d, low, high, color in boxes:
        c = [np.array(at) + r * (x + sx * w / 2) + facing * (y + sy * d / 2) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        v = [np.array([*p, foot + z * k]) for z in (low, high) for p in c]
        for q in ((0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7), (4, 5, 6, 7)):
            yield [v[q[n]] for n in (0, 1, 2, 0, 2, 3)], color


POLE, HOUSING, LAMP = "4a5557", "253539", ("d64533", "e0a63a", "3f9f68")
RED, BACK = "c0281f", "9aa3a3"


# The map files round to 10 cm, so what lies in front of something else is 15 cm in front of it.
def signal(m, at, foot, facing, reach, k):
    """A pole on the far right corner, with one light on it and one on an arm over the road."""
    reach = min(max(reach * .62, 2.6), 7.5)
    boxes = [(0, 0, .24, .24, 0, 5.9, POLE), (-reach / 2, 0, reach, .16, 5.6, 5.78, POLE)]
    for x, low in ((-reach, 4.85), (-.34, 2.9)):
        boxes.append((x, 0, .4, .3, low, low + 1.15, HOUSING))
    for q, color in turned(boxes, at, foot, facing, k):
        m.tri(q, color)
    r = -left(facing)
    for x, low in ((-reach, 4.85), (-.34, 2.9)):
        for n, color in enumerate(LAMP):
            z = low + .93 - n * .35
            c = np.array(at) + r * x - facing * .3
            v = [np.array([*(c + r * a), foot + (z + b) * k]) for a, b in ((-.13, -.13), (.13, -.13), (.13, .13), (-.13, .13))]
            m.tri([v[n] for n in (0, 1, 2, 0, 2, 3)], color)


def stop(m, at, foot, facing, k):
    """A red octagon with a white rim, on a pole."""
    for q, color in turned([(0, 0, .12, .12, 0, 2.2, BACK)], at, foot, facing, k):
        m.tri(q, color)
    r = -left(facing)
    for size, out, color, side in ((.46, .15, "f2f2ee", 1), (.38, .3, RED, 1), (.46, 0, BACK, -1)):
        ring = [np.array([*(np.array(at) + r * size * math.cos(t) - facing * out), foot + (2.45 + size * math.sin(t)) * k])
                for t in (np.arange(8) + .5) * math.pi / 4][::side]
        m.tri([ring[n] for j in range(1, 7) for n in (0, j, j + 1)], color)
