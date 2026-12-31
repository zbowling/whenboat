"""The hand-built estuary bridges of models.py, laid along the real road at its real width and height."""
import json, struct
from functools import cache
from pathlib import Path
import numpy as np, shapely as sh
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
import frame as f
from shapes import paint

BAY = Path(__file__).parents[5] / "web/brand/bay/bay.glb"
LAYER = "blocks"
DECK = .0003  # how high the decks are
RAMP = .00095  # how far the ramps reach past a bridge's ends
# Where a road turns more than this, in radians, the long triangles of its bridge are cut to bend with it.
BEND = .03
# From the model's heights to the new ones: the water, the pavement at the foot of the ramps, and the deck.
FROM, TO = (-.0012, 0, .0002, .00035, .0008), (-.0004, 0, .00008, f.FLAT + .00001, DECK)


def parts(tri):
    """The number of the connected piece each triangle is in."""
    flat = np.round(tri.reshape(-1, 3) * 1e6).astype("i8")
    corner = np.unique(flat, axis=0, return_inverse=True)[1].reshape(-1, 3)
    n = corner.max() + 1
    links = coo_matrix((np.ones(len(corner) * 2), (corner[:, [0, 1]].T.ravel(), corner[:, [1, 2]].T.ravel())), (n, n))
    return connected_components(links, False)[1][corner[:, 0]]


def along(bridge, tri):
    """Every corner's way along the bridge and to its left."""
    a, b = np.array(bridge["ends"])
    d = (b - a) / np.linalg.norm(b - a)
    p = np.stack([tri[..., 0], -tri[..., 2]], -1) - a
    return p @ d, p @ [-d[1], d[0]], np.linalg.norm(b - a)


def forward(bridge):
    """The way along the bridge, as the model has its corners."""
    a, b = np.array(bridge["ends"])
    d = (b - a) / np.linalg.norm(b - a)
    return np.array([d[0], 0, -d[1]])


def pick(bridge, tri):
    """Which triangles of the map's blocks are the bridge."""
    u, v, long = along(bridge, tri)
    right, left = bridge["reach"]
    inside = ((u > -.0014) & (u < long + .0014) & (v > -right) & (v < left)).all(1)
    piece = parts(tri)
    return (np.bincount(piece, inside) == np.bincount(piece))[piece]


@cache
def blocks():
    data = BAY.read_bytes()
    size = struct.unpack_from("<I", data, 12)[0]
    doc = json.loads(data[20:20+size])

    def read(index, kind, wide, step):
        a = doc["accessors"][index]
        start = 28 + size + doc["bufferViews"][a["bufferView"]].get("byteOffset", 0) + a.get("byteOffset", 0)
        return np.frombuffer(data, kind, a["count"] * step, start).reshape(-1, step)[:, :wide]
    node = next(n for n in doc["nodes"] if n.get("name") == LAYER)
    p = doc["meshes"][node["mesh"]]["primitives"][0]
    index = doc["accessors"][p["indices"]]
    corners = read(p["indices"], {5125: "u4", 5123: "u2"}[index["componentType"]], 1, 1).ravel()
    color = read(p["attributes"]["COLOR_0"], "u2", 3, 4) / 65535
    return read(p["attributes"]["POSITION"], "f4", 3, 3).astype("f8")[corners].reshape(-1, 3, 3), color[corners].reshape(-1, 3, 3)


def concrete(m, bridge):
    """A low deck of concrete on bents, along the road's own bends."""
    way = sh.LineString(np.array(bridge["path"]) * f.SCALE)
    half, k = bridge["wide"] / 2, f.TALL / f.SCALE
    s = np.linspace(0, way.length, round(way.length / 6) + 1)
    p = np.array([way.interpolate(t).coords[0] for t in s])
    ahead = np.gradient(p, axis=0)
    ahead /= np.linalg.norm(ahead, axis=1)[:, None]
    left = np.column_stack([-ahead[:, 1], ahead[:, 0]])
    # From the ground at each shore up to boats' height within 50 m.
    t = np.clip(np.minimum(s, way.length - s) / 50, 0, 1)
    z = f.FLAT + .1 * k + (DECK - f.FLAT) * t * t * (3 - 2 * t)

    def strip(a, b, low, high, color):
        """A beam along the deck between two distances from its middle and two heights above it, in metres."""
        ring = [np.column_stack([p + left * u, z + h * k]) for u, h in ((a, high), (b, high), (b, low), (a, low))]
        for q, r in zip(ring, ring[1:] + ring[:1]):
            for i in range(len(p) - 1):
                m.tri([q[i], q[i + 1], r[i + 1]], color)
                m.tri([q[i], r[i + 1], r[i]], color)
    strip(half, -half, -.9, 0, "a1b1b8")
    for side in (-1, 1):
        a, b = sorted((side * half, side * (half - .35)))
        strip(b, a, 0, .95, "e9edec")
        a, b = sorted((side * (half - .35), side * (half - 1.9)))
        strip(b, a, 0, .18, "cdd4d2")
    for i in range(1, len(s) - 2):
        if i % 2 == 0:
            strip_ = [p[i] + left[i] * u + ahead[i] * v for u, v in ((.07, 0), (-.07, 0), (-.07, 3), (.07, 3))]
            x = [(*q, z[i] + .06 * k) for q in strip_]
            m.tri([x[0], x[1], x[2]], "e6c56f")
            m.tri([x[0], x[2], x[3]], "e6c56f")
        if i % 3 == 0 and 14 < s[i] < way.length - 14:
            across = sh.LineString([p[i] - left[i] * (half - .6), p[i] + left[i] * (half - .6)])
            m.walls(across.buffer(.6, cap_style="flat"), z[i] - 2.1 * k, z[i] - .9 * k, "b7bdb9")
            for u in (-.68, 0, .68):
                m.walls(sh.Point(p[i] + left[i] * u * half).buffer(.45, quad_segs=2), -.0004, z[i] - 2 * k, "a9afab")


def sliced(tri, color, u, lines):
    """Cuts triangles across the bridge at each of `lines` of `u`, each corner's way along it, so that a long one can follow a bend."""
    corners = np.concatenate([tri, color, u[..., None]], -1)
    for line in lines:
        side = corners[..., 6] - line
        side[abs(side) < 1e-9] = 0
        cross = (side.min(1) < 0) & (side.max(1) > 0)
        some, side = corners[cross], side[cross]
        # The corner that is alone on its side of the line comes first. One can lie on the line.
        up = (side > 0).sum(1) == 1
        lone = np.where(up, side.argmax(1), side.argmin(1))
        turn = (lone[:, None] + np.arange(3)) % 3
        some, side = np.take_along_axis(some, turn[..., None], 1), np.take_along_axis(side, turn, 1)
        a, b, c = some[:, 0], some[:, 1], some[:, 2]
        p, q = (a + (e - a) * (side[:, :1] / (side[:, :1] - side[:, [k]])) for e, k in ((b, 1), (c, 2)))
        p[:, 6] = q[:, 6] = line
        new = np.concatenate([np.stack(t, 1) for t in ((a, p, q), (p, b, c), (p, c, q))])
        size = np.linalg.norm(np.cross(new[:, 1, :3] - new[:, 0, :3], new[:, 2, :3] - new[:, 0, :3]), axis=1)
        corners = np.concatenate([corners[~cross], new[size > 1e-16]])
    return corners[..., :3], corners[..., 3:6]


def draw(m, bridge):
    if "wide" in bridge:
        concrete(m, bridge)
        return
    tri, color = blocks()
    chosen = pick(bridge, tri)
    tri, color = tri[chosen], color[chosen]
    path = np.array(bridge["path"])
    u, v, long = along(bridge, tri)
    if "ramps" in bridge:
        for foot, inner, end in ((-RAMP, .0003, 0), (long + RAMP, long - .0003, long)):
            ramp = (np.minimum(abs(u - foot), abs(u - inner)) < 2e-6).all(1) & (abs(color - paint("a1b1b8")) < .01).all((1, 2))
            tri[ramp] += ((abs(u - inner) < 2e-6) * (end - inner))[ramp][..., None] * forward(bridge)
            color[ramp] = paint(bridge["ramps"])
        u, v, long = along(bridge, tri)
    far = np.r_[0, np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))]
    way = np.unwrap(np.arctan2(*np.diff(path, axis=0).T[::-1]))
    if np.ptp(way) > BEND:
        tri, color = sliced(tri, color, u, far[1:-1] / far[-1] * (long + 2 * RAMP) - RAMP)
        u, v, long = along(bridge, tri)
    at = (u + RAMP) / (long + 2 * RAMP) * far[-1]

    def spot(t):
        t = np.asarray(t)
        out = np.stack([np.interp(t, far, path[:, k]) for k in (0, 1)], -1)
        first, last = path[1] - path[0], path[-1] - path[-2]
        out += np.minimum(t, 0)[..., None] * first / np.linalg.norm(first)
        return out + np.maximum(t - far[-1], 0)[..., None] * last / np.linalg.norm(last)
    # The road bends evenly, so that the rails beside it do too.
    way = spot(at + .0004) - spot(at - .0004)
    way /= np.linalg.norm(way, axis=-1)[..., None]
    p = spot(at) + np.stack([-way[..., 1], way[..., 0]], -1) * (v * bridge["across"])[..., None]
    z = tri[..., 1]
    z = np.where(z > FROM[-1], TO[-1] + (z - FROM[-1]) * .85, np.interp(z, FROM, TO))
    m.p.append(np.concatenate([p * f.SCALE, z[..., None]], -1).reshape(-1, 3))
    m.n.append(np.full((len(tri) * 3, 3), np.nan))
    m.c.append(color.reshape(-1, 3))


def middle(bridge):
    return tuple(np.mean(bridge["ends"], 0))
