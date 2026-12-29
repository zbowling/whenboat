"""Triangles, buildings and ribbons in real metres, put on the table as they are saved."""
import json, math, struct
import mapbox_earcut, numpy as np, shapely as sh
import frame as f


CROWN = .01


def linear(c):
    return c / 12.92 if c <= .04045 else ((c + .055) / 1.055) ** 2.4


def paint(c):
    return tuple(linear(v) for v in ([int(c[i:i+2], 16) / 255 for i in (0, 2, 4)] if isinstance(c, str) else c))


class Mesh:
    """Vertices are x, y in real metres and the table's own height."""

    def __init__(self):
        self.p, self.c, self.n = [], [], []

    def tri(self, points, color, normal=None):
        points = np.asarray(points, "f8").reshape(-1, 3)
        self.p.append(points)
        self.n.append(np.full(points.shape, np.nan) if normal is None else normal)
        self.c.append(np.broadcast_to(paint(color), points.shape))

    def flat(self, area, height, color):
        """`height` is a number, or a function of x and y."""
        for q in sh.get_parts(area):
            if q.geom_type != "Polygon" or q.area < .2:
                continue
            rings = [np.asarray(r.coords)[:-1, :2] for r in (q.exterior, *q.interiors)]
            v = np.concatenate(rings)
            v = v[mapbox_earcut.triangulate_float64(v, np.cumsum([len(r) for r in rings]).astype("u4"))]
            z = height(*v.T) if callable(height) else np.full(len(v), height)
            t = np.column_stack([v, z]).reshape(-1, 3, 3)
            a, b = t[:, 1] - t[:, 0], t[:, 2] - t[:, 0]
            down = a[:, 0] * b[:, 1] - a[:, 1] * b[:, 0] < 0
            t[down] = t[down][:, ::-1]
            if not callable(height):
                self.tri(t, color)
                continue
            # Ground is smooth: its normals follow the slope over 16 m, not each triangle.
            x, y = t.reshape(-1, 3)[:, :2].T
            n = np.column_stack([(height(x - 8, y) - height(x + 8, y)) * f.SCALE / 16, np.ones(len(x)),
                                 (height(x, y + 8) - height(x, y - 8)) * f.SCALE / 16])
            self.tri(t, color, n / np.linalg.norm(n, axis=1)[:, None])

    def walls(self, area, low, high, color):
        for q in sh.get_parts(area):
            if q.geom_type == "Polygon":
                q = sh.orient_polygons(q)
                for r in (q.exterior, *q.interiors):
                    self.fence(np.asarray(r.coords)[:, :2], low, high, color)

    def fence(self, line, low, high, color):
        """A wall along a line; its low and high edges may change along it."""
        low, high = (np.broadcast_to(v, len(line)) for v in (low, high))
        a, b = np.column_stack([line, low]), np.column_stack([line, high])
        self.tri(np.stack([a[:-1], a[1:], b[1:], a[:-1], b[1:], b[:-1]], 1), color)

    def arrays(self, origin):
        p = np.concatenate(self.p)
        c = np.concatenate(self.c)
        p = np.column_stack([(p[:, 0] - origin[0]) / f.SCALE, p[:, 2], -(p[:, 1] - origin[1]) / f.SCALE])
        t = p.reshape(-1, 3, 3) * 1e4
        n = np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0])
        size = np.linalg.norm(n, axis=1)
        real = np.repeat(size > 1e-9, 3)
        n = np.repeat(n / np.maximum(size, 1e-12)[:, None], 3, 0)
        given = np.concatenate(self.n)
        n = np.where(np.isnan(given), n, given)
        p, n, c = p[real], n[real], c[real]
        _, first, same = np.unique(np.round(np.column_stack([p * 2e7, n * 100, c * 4000])).astype("i8"), axis=0,
                                   return_index=True, return_inverse=True)
        return p[first].astype("f4"), n[first].astype("f4"), c[first].astype("f4"), same.ravel().astype("u4")


def blob(seed):
    """A tree CROWN high and wide: a rounded crown with uneven sides. All meshes of a file share one step between
    positions, so none may be larger than the tile."""
    rng = np.random.default_rng(seed)
    p, idx = [(0, .97, 0)], []
    around = 7
    rings = [(.80, .33), (.52, .50), (.27, .34)]
    for h, r in rings:
        for k in range(around):
            a = 2 * math.pi * (k + rng.uniform(-.2, .2)) / around
            q = r * rng.uniform(.85, 1.12)
            p.append((q * math.cos(a), h + rng.uniform(-.04, .04), q * math.sin(a)))
    p.append((0, .22, 0))
    end = len(p) - 1
    for k in range(around):
        m = (k + 1) % around
        idx += [(0, 1 + m, 1 + k), (end, 1 + 2*around + k, 1 + 2*around + m)]
        for r in (0, around):
            a, b, c, d = 1 + r + k, 1 + r + m, 1 + r + around + m, 1 + r + around + k
            idx += [(a, b, c), (a, c, d)]
    p = np.array(p)
    n = p - (0, .5, 0)
    n[:, 1] *= .9
    n /= np.linalg.norm(n, axis=1)[:, None]
    # The trunk, four sides that reach a little into the ground.
    foot, n = len(p), list(n)
    trunk = [(r * math.cos(a), h, r * math.sin(a)) for h, r in ((-.06, .075), (.36, .055)) for a in np.arange(4) * math.pi / 2]
    p = np.concatenate([p, trunk])
    n = np.concatenate([n, [(q[0] / math.hypot(q[0], q[2]), 0, q[2] / math.hypot(q[0], q[2])) for q in trunk]])
    for k in range(4):
        a, b = foot + k, foot + (k + 1) % 4
        idx += [(a, b + 4, b), (a, a + 4, b + 4)]
    return (p * CROWN).astype("f4"), n.astype("f4"), np.array(idx, "u4").ravel()


def glb(path, meshes, nodes):
    """`meshes`: position, normal, color and index arrays. `nodes`: glTF nodes that place them."""
    body, views, accessors, out = [], [], [], []
    size = 0

    def add(a, kind, width):
        nonlocal size
        body.append(a.tobytes())
        views.append({"buffer": 0, "byteOffset": size, "byteLength": a.nbytes})
        size += a.nbytes
        more = {"min": a.min(0).tolist(), "max": a.max(0).tolist()} if width == "VEC3" else {}
        accessors.append({"bufferView": len(views) - 1, "componentType": kind, "count": len(a), "type": width, **more})
        return len(accessors) - 1
    for p, n, c, i in meshes:
        out.append({"primitives": [{"attributes": {"POSITION": add(p, 5126, "VEC3"), "NORMAL": add(n, 5126, "VEC3"),
                                                   "COLOR_0": add(c, 5126, "VEC3")}, "indices": add(i, 5125, "SCALAR")}]})
    head = json.dumps({"asset": {"version": "2.0"}, "scene": 0, "scenes": [{"nodes": list(range(len(nodes)))}],
                       "nodes": nodes, "meshes": out, "buffers": [{"byteLength": size}], "bufferViews": views,
                       "accessors": accessors}).encode()
    head += b" " * (-len(head) % 4)
    path.write_bytes(struct.pack("<4sII", b"glTF", 2, 28 + len(head) + size) + struct.pack("<II", len(head), 0x4E4F534A)
                     + head + struct.pack("<II", size, 0x4E4942) + b"".join(body))
