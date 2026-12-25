"""Turn WhenBoat's Protomaps extract into a low relief coastline in metres."""
import gzip
import json
import math
import sys

import mapbox_vector_tile
import numpy as np
import shapely as sh
import triangle
from rasterio.enums import Resampling
from rasterio.merge import merge
from pmtiles.reader import MmapSource, Reader
from scipy.ndimage import gaussian_filter, map_coordinates
from shapely.geometry import shape

from landscape import city_detail, landscape

# Local tangent plane for a 1:36000 table. Keep in sync with Bay.kt.
LON, LAT = -122.35, 37.89
X, Y = 2.44, 3.09
W, NORTH, SOUTH = .56, .8, -.895

def tile(lon, lat, N):
    return ((lon + 180) / 360 * N,
            (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * N)

def point(x, y, N):
    lon = x / N * 360 - 180
    lat = math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * y / N))))
    return (round((lon - LON) * X, 6), round((lat - LAT) * Y, 6))

def tiles(archive, Z, bounds=None):
    N = 2**Z
    west,south,east,north = bounds or (LON-W/X,LAT+SOUTH/Y,LON+W/X,LAT+NORTH/Y)
    left, top = tile(west, north, N)
    right, bottom = tile(east, south, N)
    for x in range(int(left), int(right)+1):
        for y in range(int(top), int(bottom)+1):
            data = archive.get(Z, x, y)
            if not data:
                raise ValueError(f"Missing tile {Z}/{x}/{y}")
            layers = mapbox_vector_tile.decode(gzip.decompress(data), default_options={
                "transformer": lambda a,b: point(x + a/4096, y + 1 - b/4096, N)
            })
            yield layers, sh.box(*point(x,y+1,N), *point(x+1,y,N))

def read(archive):
    for layers, clip in tiles(archive, 13):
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
    archive = Reader(MmapSource(stream))
    land = sh.union_all(list(read(archive)), grid_size=.00001)
    roads, city, green, woods = landscape(tiles(archive, 12))
rim = sh.box(-W+.055,SOUTH+.055,W-.055,NORTH-.055).buffer(.055,quad_segs=6)
# Keep the piers in the central Bay. Round isolated slivers and remove tiny
# holes before triangulation, with coarser detail beyond the shipping channel.
land = land.intersection(rim)
focus = sh.union_all([sh.box(-.34,-.4,.24,-.11), sh.box(-.4,.155,-.37,.185),
                      sh.box(-.278,-.13,-.188,-.034), sh.box(-.34,-.125,-.3,-.081)])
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

# Average the USGS tiles in geographic coordinates before sampling. One
# pixel spans 90 m on the ground. Smooth small ravines at tabletop scale.
step = .0025
dem, transform = merge(sys.argv[3:], bounds=(LON-W/X, LAT+SOUTH/Y, LON+W/X, LAT+NORTH/Y),
                       res=(step/X, step/Y), resampling=Resampling.average)
if not np.isfinite(dem).all() or dem.min() < -100 or dem.max() > 1000:
    raise ValueError("Check Bay elevation coverage and units")
elevations = gaussian_filter(dem[0], sigma=1.7)

# Small islands and the towns under steep hills keep the shape of the source
# tiles. Each has its bounds, its
# relief in metres of land to metres on the table, the distance between
# samples and the width of its shore. Yerba Buena stands taller so that the
# hill holds the bridge tunnel, whose deck is raised for the ferries.
islands = [
    ((-.052,-.2585,-.0215,-.2325), 2.5, .0021, .0012),
    ((-.186,-.202,-.170,-.189), 2, .0011, .0006),
    ((-.236,-.117,-.165,-.054), 1.65, .0045, .003),
    ((-.294,-.085,-.215,-.035), 1.65, .0035, .002),
    ((-.336,-.125,-.300,-.056), 1.65, .0035, .002),
    # The bluffs that carry the Golden Gate Bridge, and Telegraph Hill.
    ((-.326,-.272,-.288,-.238), 1.65, .0018, .0008),
    ((-.346,-.206,-.306,-.160), 1.65, .0022, .0008),
    ((-.150,-.285,-.124,-.259), 1.65, .0014, .0006),
]
gate = sh.union_all([sh.box(*islands[i][0]) for i in (5, 6)])
telegraph = sh.box(*islands[7][0])
# The Golden Gate Bridge's deck where it runs just above the ground.
decks = sh.MultiLineString([[(-.3107,-.2484),(-.3088,-.2532)],
                            [(-.3162,-.1899),(-.3165,-.1869),(-.3172,-.1813),(-.3191,-.1783)]])
approaches = sh.MultiLineString([[(-.0425,-.2537),(-.0400,-.2509)], [(-.0357,-.2461),(-.031,-.241)]])
portals = [(-.03992,-.25082), (-.03579,-.24627)]
tunnel = sh.LineString([(-.0395,-.2504),(-.0363,-.2468)])
fine, fine_transform = merge(sys.argv[3:], bounds=(LON-.35/X, LAT-.265/Y, LON-.018/X, LAT-.02/Y))
fine = gaussian_filter(fine[0], sigma=.8)

# Keep the miniature streets and the ends of both bridges level.
plazas = sh.union_all([sh.box(*bounds) for bounds in [
    (-.403,.16,-.372,.18), (-.2625,-.056,-.255,-.050),
    (-.2105,-.0725,-.2022,-.0635), (-.072,-.232,-.031,-.175),
    (-.22,-.394,-.081,-.25), (-.3165,-.112,-.3,-.088),
    (-.134,-.895,-.008,-.79), (.253,-.593,.366,-.45),
    (-.097,-.722,-.052,-.687), (.169,.617,.246,.684),
    (-.048,.039,.007,.087), (.05,-.5,.338,-.203),
    (-.321,.154,-.30,.17), (-.15,.127,-.125,.14), (.292,.49,.312,.55),
]]).difference(telegraph)

def heights(xy):
    x, y = xy.T
    col, row = ~transform * (LON+x/X, LAT+y/Y)
    metres = map_coordinates(elevations, [row-.5, col-.5], order=1, mode="nearest")
    away = sh.distance(sh.points(xy), plazas)
    z = np.maximum(metres-10, 0) * np.clip((away-.010)/.020, 0, 1) * 1.65
    col, row = ~fine_transform * (LON+x/X, LAT+y/Y)
    metres = map_coordinates(fine, [row-.5, col-.5], order=1, mode="nearest")
    for bounds, relief, _, _ in islands:
        box = sh.box(*bounds)
        inside = sh.contains_xy(box, x, y)
        near = np.maximum(metres, 0) * np.clip(away/.006, 0, 1) * relief
        if box.intersects(gate):
            # These bluffs run on into the hills around them.
            t = np.clip(sh.distance(sh.points(xy), box.exterior)/.006, 0, 1)
            near = near*t + z*(1-t)
        z[inside] = near[inside]
    z = z/36000
    under = sh.distance(sh.points(xy), decks) < .0017
    z[under] = np.minimum(z[under], .0024)
    # Cut the approaches to the Yerba Buena tunnel down to the bridge deck and
    # keep the hill closed over the tunnel. Its portals stand between the two.
    spots = sh.points(xy)
    axis = sh.LineString([(-.0425,-.2537), (-.031,-.241)])
    corridor = sh.distance(spots, axis) < .0028
    along = sh.line_locate_point(axis, spots)
    west, east = (sh.line_locate_point(axis, sh.Point(p)) for p in portals)
    over = (along > west) & (along < east)
    z[corridor & over] = np.maximum(z[corridor & over], .0059)
    z[corridor & ~over] = np.minimum(z[corridor & ~over], .0030)
    return z

# Offset neighboring samples so the slopes have no visible square grid.
spacing = .011
ys, xs = np.mgrid[SOUTH+spacing/2:NORTH:spacing, -W+spacing/2:W:spacing]
sites = np.column_stack((xs.ravel(), ys.ravel()))
sites += np.random.default_rng(42).uniform(-.003, .003, sites.shape)
for bounds, relief, gap, _ in islands:
    west, south, east, north = bounds
    ys, xs = np.mgrid[south:north:gap, west:east:gap]
    close = np.column_stack((xs.ravel(), ys.ravel()))
    close += np.random.default_rng(7).uniform(-gap*.27, gap*.27, close.shape)
    if relief == 2.5:
        # Follow the tunnel and the cuts on either side of it closely.
        lines = [tunnel, *approaches.geoms]
        rows = [line.offset_curve(side).segmentize(.0012) for line in lines for side in (-.0026,-.0013,0,.0013,.0026)]
        close = np.vstack((close[sh.distance(sh.points(close), sh.union_all(lines)) > .0036],
                           *(np.asarray(row.coords) for row in rows)))
    sites = np.vstack((sites[~sh.contains_xy(sh.box(*bounds), *sites.T)], close))
# Road outlines share the terrain mesh so they follow every slope without
# flicker. Keep them off the water and out of the hand-built bridge decks.
outlines = sh.union_all([area.boundary for area in (roads, city, green)], grid_size=.00001)
# The bridge model draws the freeway across Yerba Buena.
outlines = outlines.difference(sh.box(*islands[0][0]))
for area in (roads, city, green):
    sh.prepare(area)
# The Presidio and Golden Gate Park get denser groves at street zoom.
parks = green.intersection(sh.box(-.396,-.391,-.245,-.245))
groves = woods.union(parks).buffer(-.003).difference(roads.buffer(.004)).difference(plazas)
sh.prepare(groves)
rng = np.random.default_rng(17)

def surface(p):
    # Preserve the shoreline and every hole while adding points inland.
    p = sh.orient_polygons(sh.segmentize(p, spacing))
    rings = [np.asarray(r.coords)[:-1] for r in [p.exterior, *p.interiors]]
    segments, edges = [], []
    for ring in rings:
        start = len(segments)
        edges.append(list(range(start, start+len(ring))))
        segments.extend(zip(edges[-1], edges[-1][1:]+[start]))
    edge = np.concatenate(rings)
    inset = p.buffer(-.00008)
    lines = sh.segmentize(outlines.intersection(inset), spacing)
    paths = [np.asarray(line.coords) for line in sh.get_parts(lines) if line.length > 0]
    if paths:
        coords, ids = np.unique(np.vstack(paths), axis=0, return_inverse=True)
        ids = ids.ravel()+len(edge)
        offset = 0
        for path in paths:
            indices = ids[offset:offset+len(path)]
            segments.extend(zip(indices[:-1], indices[1:]))
            offset += len(path)
    else:
        coords = np.empty((0, 2))
    inside = sh.contains_xy(p, *sites.T)
    xy = np.vstack((edge, coords, sites[inside]))
    mesh = triangle.triangulate({"vertices": xy, "segments": segments}, "pQ")
    assert len(mesh["vertices"]) == len(xy)
    faces = mesh["triangles"]
    centers = xy[faces].mean(axis=1).T
    top = faces[sh.contains_xy(p, *centers)]
    a,b,c = xy[top].transpose(1,0,2)
    areas = np.linalg.det(np.stack((b-a, c-a), axis=1))/2
    assert (areas > 0).all() and math.isclose(areas.sum(), p.area)

    # The edge of the table cuts through hills. Taper only at the sea.
    boundary = sh.distance(sh.points(edge), rim.boundary) < .0001
    z = heights(xy)
    z[:len(edge)] *= boundary
    inland = sh.points(xy[len(edge):])
    shore = sh.difference(p.exterior, rim.boundary.buffer(.0001))
    width = np.full(len(inland), .010)
    for bounds, _, _, bank in islands:
        width[sh.contains_xy(sh.box(*bounds), *xy[len(edge):].T)] = bank
    z[len(edge):] *= np.minimum(1, sh.distance(inland, shore)/width)

    # Give each inland reservoir one water level just below its banks.
    lakes = []
    for hole, indices in zip(p.interiors, edges[1:]):
        level = np.median(heights(edge[indices]))
        if level > 0:
            z[indices] = level
            for face in faces[sh.contains_xy(sh.Polygon(hole), *centers)]:
                lakes.append([[*xy[i], level] for i in face])
    xyz = np.column_stack((xy, .0015+z))
    mid = xy[top].mean(axis=1).T
    zone = np.select([sh.contains_xy(region, *mid) for region in (roads, green, city)],
                     [3, 1, 2], 0)
    # The freeway runs under Yerba Buena, so the hill keeps its grass.
    hill = sh.contains_xy(sh.box(*islands[0][0]), *mid)
    zone[hill & (zone != 0)] = 0
    # Alcatraz is bare rock where it is steep.
    rock = sh.contains_xy(sh.box(*islands[1][0]), *mid)
    a,b,c = xyz[top].transpose(1,0,2)
    slope = np.cross(b-a, c-a)
    zone[rock & (slope[:,2] < .93*np.linalg.norm(slope, axis=1))] = 4
    # Plant small groups at actual terrain vertices away from roads and docks.
    candidates = xyz[len(edge)+len(coords):]
    trees = candidates[sh.contains_xy(groves, *candidates[:,:2].T)]
    trees = trees[rng.random(len(trees)) < np.where(sh.contains_xy(parks, *trees[:,:2].T), .52, .14)]
    # Yerba Buena is wooded above its shore, with trees to its own scale.
    wooded = sh.contains_xy(sh.box(*islands[0][0]), *candidates[:,:2].T)
    open_road = sh.distance(sh.points(candidates[:,:2]), approaches) > .0034
    trees = trees[~sh.contains_xy(sh.box(*islands[0][0]), *trees[:,:2].T)]
    # Keep the trees beside the Golden Gate Bridge below its deck.
    small = sh.contains_xy(gate, *trees[:,:2].T)
    clear = sh.distance(sh.points(trees[:,:2]), decks) > .0035
    trees = [[*spot, .6] for spot in trees[~small].tolist()] + [[*spot, .35] for spot in trees[small & clear].tolist()]
    trees += [[*spot, .32] for spot in candidates[wooded & (candidates[:,2] > .0026) & open_road].tolist()]
    return {"points": xyz.tolist(), "zone": zone.tolist(), "edges": edges,
            "top": top.tolist(), "lakes": lakes, "trees": trees}

with open(sys.argv[2], "rb") as stream:
    archive = Reader(MmapSource(stream))
    # Skip tiles outside the illustrated neighborhoods and airport terminals.
    boxes = [(-122.519,37.94,-122.5,37.951), (-122.464,37.865,-122.449,37.88),
             (-122.381,37.813,-122.361,37.835), (-122.45,37.76,-122.38,37.81), (-122.313,37.742,-122.189,37.824),
             (-122.49,37.847,-122.47,37.872), (-122.396,37.606,-122.377,37.623),
             (-122.229,37.711,-122.207,37.736)]
    city_tiles = (pair for bounds in boxes for pair in tiles(archive, 15, bounds))
    detail = city_detail(city_tiles, land, roads)
detail["islands"] = [surface(p) for p in parts]
json.dump(detail, sys.stdout)
