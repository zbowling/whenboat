"""The hand-built estuary bridges of models.py, laid along the real road at its real width and height."""
import json, struct
from functools import cache
from pathlib import Path
import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
import frame as f

BAY = Path(__file__).parents[5] / "web/brand/bay/bay.glb"
LAYER = "blocks"
RAMP = .00095  # how far the ramps reach past a bridge's ends
# From the model's heights to the new ones: the water, the pavement at the foot of the ramps, and the deck.
FROM, TO = (-.0012, 0, .0002, .00035, .0008), (-.0004, 0, .0002, .00031, .00048)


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


def draw(m, bridge):
    tri, color = blocks()
    chosen = pick(bridge, tri)
    tri, color = tri[chosen], color[chosen]
    u, v, long = along(bridge, tri)
    path = np.array(bridge["path"])
    far = np.r_[0, np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))]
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
