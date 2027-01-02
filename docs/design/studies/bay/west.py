"""Adds the hills west of the table to bay.glb, from Mount Tamalpais to beyond Lucas Valley: `python3 west.py bay.glb`.

coast.py draws the ground up to x = -.56. The tiles reach farther, to Fairfax, and would end in the air there. Run it once
on a new bay.glb, before tiles/split.py.
"""
import json
import struct
import sys
import urllib.request
from pathlib import Path

import numpy as np
from rasterio.io import MemoryFile
from scipy.ndimage import gaussian_filter, map_coordinates
from scipy.spatial import Delaunay

ELEVATION = "https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer/exportImage"
# In table units. What lies near the edges is under the mist.
WEST, EAST, NORTH, SOUTH = -.78, -.56, -.8, .1
SPACING = .0065
# Greens by height, as coast.py's ground has them next to this.
RAMP = [(0, (.366, .651, .451)), (.003, (.305, .591, .386)), (.0055, (.242, .515, .296)), (.0085, (.258, .521, .262)),
        (.012, (.195, .434, .223)), (.016, (.258, .474, .212)), (.021, (.387, .533, .225)), (.027, (.497, .578, .25))]
LAKE = (1790 / 65535, 22721 / 65535, 40449 / 65535)
DTYPES = {5126: "f4", 5123: "u2", 5120: "i1", 5125: "u4"}


def metres():
    """Elevations as a grid whose first row is in the north, 30 m apart."""
    west, east, south, north = WEST / 2.44 - 122.35, EAST / 2.44 - 122.35, 37.89 - SOUTH / 3.09, 37.89 - NORTH / 3.09
    size = f"{round((EAST - WEST) * 1200)},{round((SOUTH - NORTH) * 1200)}"
    url = (f"{ELEVATION}?bbox={west},{south},{east},{north}&bboxSR=4326&imageSR=4326&size={size}"
           "&format=tiff&pixelType=F32&interpolation=RSP_BilinearInterpolation&f=image")
    with urllib.request.urlopen(url, timeout=90) as r, MemoryFile(r.read()) as f, f.open() as d:
        return np.maximum(np.nan_to_num(d.read(1)), 0)


def read(path):
    b = path.read_bytes()
    n = struct.unpack("<I", b[12:16])[0]
    return json.loads(b[20:20 + n]), b[28 + n:]


def column(g, body, i):
    a = g["accessors"][i]
    v, t, k = g["bufferViews"][a["bufferView"]], np.dtype(DTYPES[a["componentType"]]), 3 if a["type"] == "VEC3" else 1
    at = v.get("byteOffset", 0) + a.get("byteOffset", 0)
    return np.array(np.ndarray((a["count"], k), t, body, at, (v.get("byteStride") or k * t.itemsize, t.itemsize)))


def main(path):
    g, body = read(path)
    bay = next(m for m in g["meshes"] if m["name"] == "bay")["primitives"][0]
    ids = [bay["attributes"]["POSITION"], bay["attributes"]["NORMAL"], bay["attributes"]["COLOR_0"], bay["indices"]]
    spots, normals, colors, faces = (column(g, body, i) for i in ids)
    if spots[:, 0].min() < EAST - .01:
        sys.exit("bay.glb has these hills already.")

    # The ground's own edge, so that the two meet without a gap.
    edge = spots[(spots[:, 0] < EAST + .0002) & (spots[:, 2] < SOUTH)]
    zs = np.unique(np.round(edge[:, 2], 4))
    seam = np.array([(EAST, edge[np.abs(edge[:, 2] - z) < .0001][:, 1].max(), z) for z in zs])

    raw = metres()
    smooth = gaussian_filter(raw, 2.5)
    rng = np.random.default_rng(42)
    x, z = np.meshgrid(np.arange(WEST, EAST - SPACING / 2, SPACING), np.linspace(NORTH, SOUTH, round((SOUTH - NORTH) / SPACING) + 1))
    inner = (x > WEST) & (z > NORTH) & (z < SOUTH)
    x, z = x + inner * rng.uniform(-.0018, .0018, x.shape), z + inner * rng.uniform(-.0018, .0018, z.shape)
    flat = np.column_stack((x.ravel(), z.ravel()))

    def sample(grid, xz):
        col, row = (xz[:, 0] - WEST) / (EAST - WEST) * grid.shape[1], (xz[:, 1] - NORTH) / (SOUTH - NORTH) * grid.shape[0]
        return map_coordinates(grid, [row - .5, col - .5], order=1, mode="nearest")

    y = np.maximum(sample(smooth, flat) - 10, 0) * 1.65 / 36000
    new = np.vstack((np.column_stack((flat[:, 0], y, flat[:, 1])), seam))
    tri = Delaunay(new[:, [0, 2]]).simplices
    n = np.cross(new[tri[:, 1]] - new[tri[:, 0]], new[tri[:, 2]] - new[tri[:, 0]])
    tri[n[:, 1] < 0] = tri[n[:, 1] < 0][:, ::-1]
    n[n[:, 1] < 0] *= -1
    keep = n[:, 1] > 1e-9
    tri, n = tri[keep], n[keep]
    bent = np.zeros_like(new)
    for k in range(3):
        np.add.at(bent, tri[:, k], n)
    bent /= np.linalg.norm(bent, axis=1, keepdims=True)
    heights, paints = zip(*RAMP)
    paint = np.column_stack([np.interp(new[:, 1], heights, c) for c in np.array(paints).T])

    # A lake is level. It gets corners of its own, for its color.
    ground = sample(raw, new[:, [0, 2]])
    level = (np.ptp(ground[tri], axis=1) < .05) & (ground[tri].min(1) > 20)
    wet = tri[level]
    tri[level] = len(new) + np.arange(wet.size).reshape(-1, 3)
    new, bent = np.vstack((new, new[wet.ravel()])), np.vstack((bent, np.tile([0., 1, 0], (wet.size, 1))))
    paint = np.vstack((paint, np.tile(LAKE, (wet.size, 1))))

    tri = tri + len(spots)
    joined = [np.vstack((spots, new.astype("f4"))), np.vstack((normals, np.round(bent * 127).astype("i1"))),
              np.vstack((colors, np.round(paint * 65535).astype("u2"))), np.vstack((faces, tri.reshape(-1, 1).astype("u4")))]
    out, moved = bytearray(), {g["accessors"][i]["bufferView"]: c for i, c in zip(ids, joined)}
    for k, v in enumerate(g["bufferViews"]):
        if k in moved:
            c = moved[k]
            wide = v.get("byteStride", c.shape[1] * c.itemsize)
            rows = np.zeros((len(c), wide), "u1")
            rows[:, :c.shape[1] * c.itemsize] = np.frombuffer(c.tobytes(), "u1").reshape(len(c), -1)
            data = rows.tobytes()
        else:
            data = body[v.get("byteOffset", 0):v.get("byteOffset", 0) + v["byteLength"]]
        out += b"\0" * (-len(out) % 4)
        v.update(byteOffset=len(out), byteLength=len(data))
        out += data
    for i, c in zip(ids, joined):
        g["accessors"][i]["count"] = len(c)
    g["accessors"][ids[0]].update(min=joined[0].min(0).tolist(), max=joined[0].max(0).tolist())
    out += b"\0" * (-len(out) % 4)
    g["buffers"][0]["byteLength"] = len(out)
    head = json.dumps(g, separators=(",", ":")).encode()
    head += b" " * (-len(head) % 4)
    path.write_bytes(struct.pack("<III", 0x46546C67, 2, 28 + len(head) + len(out)) + struct.pack("<II", len(head), 0x4E4F534A)
                     + head + struct.pack("<II", len(out), 0x004E4942) + bytes(out))
    print(len(tri), "triangles,", int(level.sum()), "of lakes, up to", round(float(raw.max())), "m")


if __name__ == "__main__":
    main(Path(sys.argv[1]))
