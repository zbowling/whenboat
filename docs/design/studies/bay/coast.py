"""Turn WhenBoat's Protomaps extract into a low relief coastline in metres."""
import gzip
import json
import math
import sys

import mapbox_vector_tile
import shapely as sh
from pmtiles.reader import MmapSource, Reader
from shapely.geometry import shape

# Local tangent plane for a 1:36000 table. Keep in sync with Bay.kt.
Z = 13
N = 2**Z
LON, LAT = -122.35, 37.89
X, Y = 2.44, 3.09
W, H = .56, .8

def tile(lon, lat):
    return ((lon + 180) / 360 * N,
            (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * N)

def point(x, y):
    lon = x / N * 360 - 180
    lat = math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * y / N))))
    return (round((lon - LON) * X, 6), round((lat - LAT) * Y, 6))

def read(archive):
    left, top = tile(LON - W/X, LAT + H/Y)
    right, bottom = tile(LON + W/X, LAT - H/Y)
    for x in range(int(left), int(right)+1):
        for y in range(int(top), int(bottom)+1):
            data = archive.get(Z, x, y)
            if not data:
                raise ValueError(f"Missing tile {Z}/{x}/{y}")
            layers = mapbox_vector_tile.decode(gzip.decompress(data), default_options={
                "transformer": lambda a,b: point(x + a/4096, y + 1 - b/4096)
            })
            clip = sh.box(*point(x,y+1), *point(x+1,y))
            # The earth polygons include inland waterways such as the Napa River.
            water = sh.union_all([
                sh.make_valid(shape(f["geometry"])) for f in layers.get("water", {}).get("features", [])
                if f["geometry"]["type"] in ("Polygon", "MultiPolygon")
                and f["properties"].get("kind") in ("water", "river", "dock")
            ])
            for f in layers.get("earth",{}).get("features",[]):
                g = shape(f["geometry"])
                if g.area:
                    yield sh.make_valid(g).difference(water).intersection(clip)

with open(sys.argv[1], "rb") as stream:
    land = sh.union_all(list(read(Reader(MmapSource(stream)))), grid_size=.00001)
rim = sh.box(-W+.055,-H+.055,W-.055,H-.055).buffer(.055,quad_segs=6)
# Keep the piers in the central Bay. Round isolated slivers and remove tiny
# holes before triangulation, with coarser detail beyond the shipping channel.
land = land.intersection(rim)
focus = sh.box(-.34,-.4,.24,-.11)
coarse = land.simplify(.00085)
land = sh.union_all([coarse.difference(focus),land.intersection(focus)])
land = land.buffer(-.00014,quad_segs=2).buffer(.00028,quad_segs=3).buffer(-.00014,quad_segs=2)
land = sh.union_all([sh.Polygon(p.exterior,[h for h in p.interiors if sh.Polygon(h).area > .000012])
                     for p in sh.get_parts(land) if p.area>.000008]).simplify(.000115)

# Leave breathing room for the enlarged boats on the narrow shuttle run.
# The docks and boat reports stay anchored to their original coordinates.
channel=sh.LineString([(x*.001,y*.001) for x,y in [
    (102,-300.5),(123,-302.9),(134,-302.2),(142,-300.3),(160,-298),
    (170,-298.5),(177,-299.9),(184,-303.2),(196,-313.9)
]])
land=land.difference(channel.buffer(.00685,quad_segs=5))
land=land.buffer(-.00028,quad_segs=3).buffer(.00028,quad_segs=4).simplify(.00009)
parts = [p for p in sh.get_parts(land) if p.area > .000008]
# Triangulate before export so that even a coast with hundreds of holes
# has an upward-facing surface in a single-sided glTF renderer.
def surface(p):
    faces = sh.get_parts(sh.constrained_delaunay_triangles(p))
    assert math.isclose(sum(f.area for f in faces), p.area)
    return {
        "edges": sh.geometry.mapping(sh.orient_polygons(p))["coordinates"],
        "top": [list(sh.orient_polygons(f).exterior.coords)[:3] for f in faces],
    }

print(json.dumps([surface(p) for p in parts]))
