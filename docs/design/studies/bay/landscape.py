"""Pick the roads, buildings, piers and trees of the miniature Bay from Protomaps features."""
import colorsys
import gzip
import json
import math
import multiprocessing
import sys

import mapbox_vector_tile
import numpy as np
import shapely as sh
from pmtiles.reader import MmapSource, Reader
from rasterio.features import shapes
from rasterio.transform import from_origin
from scipy.ndimage import gaussian_filter
from shapely.geometry import shape

STREETS = {"Market Street", "Geary Boulevard", "Van Ness Avenue", "19th Avenue",
           "Bridgeway", "The Embarcadero", "Lombard Street", "Mission Street", "Broadway",
           "Telegraph Avenue", "San Pablo Avenue", "University Avenue",
           "International Boulevard", "Shattuck Avenue", "Park Street", "Otis Drive",
           "Tilden Way", "Fruitvale Avenue", "High Street", "Doolittle Drive",
           "Fernside Boulevard", "Encinal Avenue", "Central Avenue", "Lincoln Avenue",
           "Blanding Avenue", "Santa Clara Avenue", "Park Street Bridge",
           "Webster Street", "Main Street", "Wilma Chan Way", "Harrison Street",
           "Ralph Appezzato Memorial Parkway", "Atlantic Avenue", "Willie Stargell Avenue"}
WOODS = {"wood", "forest"}
PARKS = {"park", "nature_reserve", "national_park", "golf_course", "cemetery", "recreation_ground"}
YARDS = {"industrial", "commercial", "retail", "railway", "college", "university"}
ROADS = {"highway", "major_road", "minor_road"}

# Local tangent plane for a 1:36000 table. Keep in sync with Bay.kt.
LON, LAT = -122.35, 37.89
X, Y = 2.44, 3.09
Z = 15


def point(x, y, N):
    lon = x / N * 360 - 180
    lat = math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * y / N))))
    return (round((lon - LON) * X, 6), round((lat - LAT) * Y, 6))


def decode(job):
    path, spots = job
    found = {"buildings": [], "parts": [], "roads": [], "landuse": [], "piers": [], "marinas": []}
    N = 2**Z
    with open(path, "rb") as stream:
        archive = Reader(MmapSource(stream))
        for x, y in spots:
            data = archive.get(Z, x, y)
            if not data:
                continue
            clip = sh.box(*point(x, y+1, N), *point(x+1, y, N))
            layers = mapbox_vector_tile.decode(gzip.decompress(data), default_options={
                "transformer": lambda a, b: point(x + a/4096, y + 1 - b/4096, N)})

            def features(name):
                return layers.get(name, {}).get("features", [])
            for f in features("buildings"):
                props = f["properties"]
                if props["kind"] in ("building", "building_part") and "Polygon" in f["geometry"]["type"]:
                    g = sh.make_valid(shape(f["geometry"])).intersection(clip)
                    if g.area:
                        found["buildings" if props["kind"] == "building" else "parts"].append(
                            (f["id"], (props.get("height"), props.get("min_height") or 0), g))
            for f in features("roads"):
                props = f["properties"]
                line = shape(f["geometry"]).intersection(clip)
                if props.get("kind_detail") == "pier":
                    found["piers"].append(line.buffer(.00005, cap_style="flat"))
                elif props["kind"] in ROADS and not props.get("is_tunnel"):
                    found["roads"].append((props["kind"], props.get("kind_detail"), props.get("name"), line))
            for f in features("landuse"):
                kind = f["properties"]["kind"]
                if "Polygon" not in f["geometry"]["type"]:
                    continue
                if kind == "pier" or kind in WOODS | PARKS | YARDS:
                    g = sh.make_valid(shape(f["geometry"])).intersection(clip)
                    if kind == "pier":
                        found["piers"].append(g)
                    else:
                        found["landuse"].append((kind, g))
            for f in features("pois"):
                if f["properties"].get("kind") == "marina":
                    found["marinas"].append(tuple(f["geometry"]["coordinates"]))
    return found


def read_streets(path, bounds):
    """Every feature at street zoom, decoded on several cores."""
    N = 2**Z
    west, south, east, north = bounds

    def tile(lon, lat):
        return (int((lon+180)/360*N), int((1-math.asinh(math.tan(math.radians(lat)))/math.pi)/2*N))
    left, top = tile(west, north)
    right, bottom = tile(east, south)
    jobs = [(path, [(x, y) for y in range(top, bottom+1)]) for x in range(left, right+1)]
    found = {}
    with multiprocessing.get_context("fork").Pool() as pool:
        for part in pool.map(decode, jobs, chunksize=1):
            for key, items in part.items():
                found.setdefault(key, []).extend(items)
    for kind in ("buildings", "parts"):
        # A building across the edge of a tile comes in pieces.
        joined = {}
        for name, size, g in found[kind]:
            joined.setdefault(name, (size, []))[1].append(g)
        found[kind] = [(p, *size, name) for name, (size, pieces) in joined.items()
                       for p in sh.get_parts(sh.union_all(pieces) if len(pieces) > 1 else pieces[0]) if p.geom_type == "Polygon" and p.area]
    found["ids"] = [name for *_, name in found["buildings"]]
    found["buildings"] = [(p, height) for p, height, *_ in found["buildings"]]
    return found


# Walls that mapped colors are drawn in, the nearest one for each. All of them have lit floors after dark: the same
# paints are in web/brand/bay/look.json.
PAINTS = ["b5604c", "7b8794", "545d68", "3f5a78", "e3dccf", "f0eeea", "8fb3a0", "e6c56f", "7fb2c4",
          "86a7bc", "a3b7bd", "bdb4a4", "cfc8ba", "99a9a4", "c6bba9", "b9a694", "d3cbbd", "c2a896"]
MATERIALS = {"brick": "b5604c", "glass": "86a7bc", "steel": "a3b7bd", "metal": "a3b7bd", "concrete": "bdb4a4", "stone": "cfc8ba"}
NAMES = {"white": "ffffff", "black": "000000", "grey": "808080", "gray": "808080", "red": "ff0000", "blue": "0000ff",
         "aqua": "00ffff", "green": "008000", "yellow": "ffff00", "orange": "ffa500", "brown": "a52a2a", "beige": "f5f5dc",
         "tan": "d2b48c", "silver": "c0c0c0", "maroon": "800000", "navy": "000080", "teal": "008080", "pink": "ffc0cb",
         "lightgrey": "d3d3d3", "lightgray": "d3d3d3", "darkgrey": "a9a9a9", "darkgray": "a9a9a9", "cream": "fffdd0"}


def color(text):
    """A mapped color as three numbers from 0 to 1, or None when it isn't one."""
    text = NAMES.get((text or "").strip().lower(), (text or "").strip().lstrip("#"))
    if len(text) == 3:
        text = "".join(c*2 for c in text)
    try:
        return tuple(b/255 for b in bytes.fromhex(text)) if len(text) == 6 else None
    except ValueError:
        return None


def nearest(rgb):
    def lab(c):
        r, g, b = (v/12.92 if v <= .04045 else ((v+.055)/1.055)**2.4 for v in c)
        l, m, s = (v**(1/3) for v in (.4122*r+.5363*g+.0515*b, .2119*r+.6807*g+.1074*b, .0883*r+.2817*g+.63*b))
        return .2105*l+.7936*m-.0041*s, 1.978*l-2.4286*m+.4506*s, .0259*l+.7828*m-.8087*s
    return min(PAINTS, key=lambda p: math.dist(lab(rgb), lab(color(p))))


def looks(path):
    """What OpenStreetMap records of each building and part: a wall paint, a roof color, its shape and its rise in metres."""
    if not path:
        return {}
    known = {}
    with open(path) as stream:
        for e in json.load(stream)["elements"]:
            tags = e["tags"]
            wall = color(tags.get("building:colour"))
            wall = nearest(wall) if wall else MATERIALS.get(tags.get("building:material", "").split(";")[0].strip())
            top = color(tags.get("roof:colour"))
            if top:
                # Softer than the real thing, as the rest of the map is.
                hue, light, full = colorsys.rgb_to_hls(*top)
                top = bytes(round(255*c) for c in colorsys.hls_to_rgb(hue, .36+.54*light, full*.5)).hex()
            shape_ = {"side_hipped": "hipped", "half-hipped": "hipped", "pitched": "gabled", "gambrel": "gabled",
                      "geodesic_dome": "dome"}.get(tags.get("roof:shape"), tags.get("roof:shape"))
            if shape_ not in ("gabled", "hipped", "pyramidal", "cone", "dome"):
                shape_ = None
            try:
                rise = float(tags["roof:height"].removesuffix("m"))
            except (KeyError, ValueError):
                rise = None
            if wall or top or shape_:
                # The tiles number ways and relations this way.
                known[{"way": 2, "relation": 3}[e["type"]] << 44 | e["id"]] = (wall, top, shape_, rise)
    return known


def look(known, name, outline, height, plain=None):
    """How one building or part is drawn, or None when nothing is known of it."""
    wall, top, shape_, rise = known.get(name) or (None, None, None, None)
    if plain:
        wall, top = wall or plain[0], top or plain[1]
    frame = sh.minimum_rotated_rectangle(outline)
    if shape_ and (outline.area < .85*sh.convex_hull(outline).area or (shape_ == "gabled" and len(outline.exterior.coords) != 5)):
        shape_ = None
    if shape_:
        a, b, c = [sh.Point(p) for p in frame.exterior.coords[:3]]
        across = min(a.distance(b), b.distance(c))*36000
        rise = round(min(rise or across*(.5 if shape_ in ("dome", "cone") else .35), .6*height), 1)
    return (wall, top, shape_, rise if shape_ else None) if wall or top or shape_ else None


def ring(p):
    return [(round(u, 6), round(v, 6)) for u, v in sh.orient_polygons(p).exterior.coords[:-1]]


def corners(p, step):
    """Four corners do where a footprint nearly fills its bounding rectangle."""
    frame = sh.minimum_rotated_rectangle(sh.convex_hull(p))
    return frame if p.area > (.96 if step < .0001 else .86)*frame.area else sh.Polygon(p.exterior).simplify(step)


def stepped(found):
    """The mapped parts of each building, and the buildings that are only mapped as parts."""
    outlines = [p for p, _ in found["buildings"]]
    tree = sh.STRtree(outlines)
    held, alone = {}, []
    for part in found["parts"]:
        p, height, low, _ = part
        if not height or height <= low:
            continue
        around = [i for i in tree.query(p) if outlines[i].intersection(p).area > .5*p.area]
        if around:
            held.setdefault(min(around, key=lambda i: outlines[i].area), []).append(part)
        else:
            alone.append(part)
    return held, alone


def pieces(outline, height, parts, known, plain):
    """A building as pieces, each with its foot and top in metres. Ground no part covers
    is as high as the lowest part that stands on it. Bays under 30 square metres are too fine to show."""
    cover = sh.union_all([p.buffer(.00001) for p, *_ in parts])
    rest = outline.difference(cover).buffer(-.00003, join_style="mitre").buffer(.00003, join_style="mitre")
    grounded = [top for _, top, low, _ in parts if low < 4]
    low = min([*grounded, height or 12]) if grounded else height or 12
    found = [(p, 0, low, None) for p in sh.get_parts(rest) if p.geom_type == "Polygon" and p.area > 3e-8]
    found += [(p, foot if foot >= 4 else 0, top, name) for p, top, foot, name in parts if p.area > 2.4e-8]
    drawn = []
    for p, foot, top, name in found:
        shape_ = corners(p, .00005)
        if shape_.is_valid and not shape_.is_empty:
            drawn.append((ring(shape_), float(foot), float(top), look(known, name, shape_, top-foot, plain)))
    return drawn


def ribbon(lines, width, step):
    paths = sh.line_merge(sh.union_all(lines, grid_size=.00003)).simplify(step)
    return paths.buffer(width/2, quad_segs=2, join_style="mitre", mitre_limit=2).simplify(.00012)


def whole(area, smallest, hole):
    return sh.union_all([sh.Polygon(p.exterior, [r for r in p.interiors if sh.Polygon(r).area > hole])
                         for p in sh.get_parts(area) if p.area > smallest])


def towns(buildings, bounds):
    """The ground where buildings stand close together."""
    west, south, east, north = bounds
    step = .001
    c = sh.get_coordinates(sh.centroid([p for p, _ in buildings]))
    roof = np.minimum(sh.area([p for p, _ in buildings]), 2e-6)
    count, _, _ = np.histogram2d(c[:, 1], c[:, 0], weights=roof, bins=(
        np.arange(south, north+step, step), np.arange(west, east+step, step)))
    cover = gaussian_filter(count/step**2, 1.7)[::-1]
    place = from_origin(west, south+count.shape[0]*step, step, step)
    built = sh.union_all([shape(g) for g, v in shapes((cover > .125).astype("uint8"), transform=place) if v])
    return whole(built.buffer(.0008).buffer(-.0008), .00006, .00006).simplify(.0023)


# The estuary west of Main Street, wider than the real one for the ferries that
# turn there. From the terminal on, the shore is the real one.
CHANNEL = sh.LineString([(x*.001, y*.001) for x, y in [
    (102,-300.5),(123,-302.9),(134,-302.2),(142,-300.3)]]).buffer(.00685, quad_segs=5).difference(sh.box(.1290,-.312,.150,-.3035))
# The water shuttle's docks: around them the banks are low, and every building shows.
SHUTTLE = sh.MultiPoint([(.1738,-.3035), (.1750,-.2945)])
# Alameda's terminals: Seaplane Lagoon with the piers south of it, Harbor Bay
# and Main Street. Every building around the three shows too.
ALAMEDA = sh.MultiPoint([(.1257,-.3485), (.2275,-.4740), (.1365,-.3075)])
# Larkspur's terminal, between its basin and the marsh south of it.
LARKSPUR = sh.MultiPoint([(-.3875,.1685)])
# The ferry gates of San Francisco, Alameda and Larkspur, where the bank is as low.
FERRY = sh.MultiPoint([(-.1045,-.2910), (-.1025,-.2952)]).union(ALAMEDA).union(LARKSPUR).union(sh.MultiPoint([(.1225,-.3545), (.1205,-.3600), (.1225,-.3645)]))


def shoreline_street(found):
    """Main Street in Alameda follows the real shore inside the wider channel."""
    return sh.union_all([g for _, _, name, g in found["roads"] if name == "Main Street" and g.distance(CHANNEL) < .001])


def drawn(found):
    """The roads the map shows, each kind with its width: highways, named streets,
    main roads, and side streets near the terminals. The small ones stop short of
    the wider channel."""
    grids = sh.union_all([sh.box(*b) for b in GRIDS] + [sh.Polygon([
        (.103,-.306),(.215,-.301),(.335,-.36),(.319,-.452),(.246,-.453),(.105,-.373)])])
    sh.prepare(grids)
    highways, streets, main, side = [], [], [], []
    for kind, detail, name, g in found["roads"]:
        if (kind == "highway" and detail == "motorway") or detail == "trunk":
            highways.append(g)
        if kind == "major_road" and name in STREETS:
            streets.append(g)
        if detail in ("primary", "secondary", "motorway_link", "trunk_link"):
            main.append(g)
        if (kind == "major_road" or (kind == "minor_road" and detail != "service" and name)) and g.intersects(grids):
            side.append(g.intersection(grids))
    quay = CHANNEL.buffer(.0012).difference(shoreline_street(found).buffer(.003))
    main, side = [[g.difference(quay) if g.intersects(quay) else g for g in lines] for lines in (main, side)]
    return [(highways, .0015), (streets, .00085), (main, .00062), (side, .0004)]


def roadbeds(found, source):
    """The ground under every drawn road that is on land in the source, with a verge."""
    def bed(lines, width, verge):
        lines = sh.line_merge(sh.union_all(lines, grid_size=.00003))
        return sh.union_all([lines.intersection(source).buffer(width/2+.0005, cap_style="flat"),
                             lines.buffer(width/2+verge, cap_style="flat").intersection(source)])
    beds = sh.union_all([bed(lines, width, .0009) for lines, width in drawn(found)])
    return beds.difference(CHANNEL), bed([shoreline_street(found)], .00085, .0014)


def landscape(found, bounds):
    (highways, wide), (streets, narrow), *_ = drawn(found)
    roads = ribbon(highways, wide, .0004).union(ribbon(streets, narrow, .0004))
    def patches(kinds, gap, smallest):
        mass = sh.union_all([g for kind, g in found["landuse"] if kind in kinds and g.area > .0000002], grid_size=.00005)
        return whole(mass.buffer(gap, quad_segs=2).buffer(-gap*1.6, quad_segs=2).buffer(gap*.6, quad_segs=2),
                     smallest, smallest).simplify(.0023)
    woods = patches(WOODS, .0008, .00001)
    # The hillside sign is drawn larger than its park.
    sign = sh.affinity.rotate(sh.box(-.1745, -.7065, -.158, -.6965), -.42, use_radians=True).buffer(.0015)
    green = patches(PARKS | WOODS, .0012, .00002).union(sign)
    city = towns(found["buildings"], bounds).union(patches(YARDS, .0012, .00003)).difference(sign)
    return roads, city, green, woods


# Places around the terminals, where smaller buildings show too.
DISTRICTS = [
    (-.389,.17,.014,.011),   # Larkspur Landing
    (-.26,-.05,.011,.009),   # Tiburon
    (-.052,-.207,.024,.03),  # Treasure Island
    (-.32,-.101,.012,.026),  # Sausalito
    (-.086,-.848,.021,.025),  # SFO terminals
    (.364,-.428,.025,.023),  # Coliseum and arena
    (.314,-.535,.02,.033),    # Oakland terminals
    (-.168,-.296,.050,.044),  # North Beach and Nob Hill
    (-.143,-.308,.036,.051),  # Market Street and the Embarcadero
    (-.121,-.349,.033,.042),  # South Beach and Mission Bay
    (.187,-.261,.045,.055),   # Downtown Oakland
    (.171,-.289,.046,.025),   # Jack London Square
    (.269,-.381,.034,.047),   # Park Street and the Fruitvale waterfront
    (.164,-.328,.063,.032),   # Alameda Point and the west end
    (-.018,.066,.016,.016),   # Richmond ferry landing and Marina Bay
    (.208,.650,.018,.018),    # Vallejo and Mare Island
    (-.070,-.707,.017,.016),  # Oyster Point
    (.229,-.473,.013,.013),   # Harbor Bay
]
# Areas with their residential streets drawn, beside the districts.
GRIDS = [
    (-.406,.156,-.373,.18), (-.274,-.058,-.245,-.042), (.34,-.45,.39,-.405), (-.072,-.239,-.029,-.175),
    (-.222,-.393,-.078,-.252), (-.334,-.122,-.301,-.06), (.102,-.31,.258,-.208),
    (.108,-.145,.215,-.018), (-.052,.056,.005,.150), (-.100,.085,-.070,.118),
    (-.440,.235,-.395,.275), (.195,.625,.245,.675), (-.165,-.73,-.105,-.690), (.215,-.49,.245,-.455),
]
# Hand-built bridges carry the roads over the water here.
BRIDGES = [
    (-.33,-.26,-.298,-.17), (-.115,-.335,.066,-.2), (-.32,.125,-.134,.17), (.295,.5,.312,.55),
    (.27,-.445,.31,-.36), (.115,-.32,.2,-.28), (.248,-.345,.262,-.337),
]
# Hand-built models stand in for the mapped buildings here.
RESERVED = [
    (.356,-.435,.3615,-.429), (.3605,-.432,.369,-.423),
    (-.3945,.1635,-.385,.1725), (-.054,-.227,-.049,-.223), (-.046,-.223,-.036,-.215),
    (-.1298,-.294,-.1278,-.2921), (-.1155,-.3107,-.1135,-.3087),
    (.1926,-.270,.195,-.2675), (-.2023,-.3524,-.2013,-.3507),
    (-.084,-.849,-.081,-.845), (.311,-.529,.314,-.525),
    (-.1378,-.2723,-.1346,-.2691), (-.109,-.298,-.1005,-.289), (-.1135,-.3032,-.1013,-.2948),
    (-.1005,-.3485,-.092,-.341), (-.094,-.380,-.0887,-.375),
    (.173,-.319,.181,-.312), (.185,-.293,.194,-.286), (.102,-.297,.135,-.284),
    (.045,-.353,.113,-.304), (-.0222,.0590,-.0182,.0685), (-.186,-.202,-.170,-.189),
    (-.253,-.419,-.2485,-.414), (.2246,-.0558,.2252,-.0551), (-.2425,-.2715,-.2377,-.2667),
    (-.2707,-.3636,-.2673,-.3618), (.3665,-.2555,.370,-.2522), (-.0395,.0475,-.0372,.0498), (.0597,-.2835,.0997,-.262),
]


def shore_distance(p, bay):
    return sh.distance(p, bay)*1000


def city_detail(found, land, roads, bay, docks, known):
    allowed = land.buffer(-.0002).difference(sh.union_all([roads.buffer(.00012), *(sh.box(*b) for b in RESERVED)]))
    sh.prepare(allowed)
    sh.prepare(bay)
    held, alone = stepped(found)
    mapped = [(p, max([h or 0, *(top for _, top, *_ in held.get(i, []))])) for i, (p, h) in enumerate(found["buildings"])]
    mapped += [(p, top) for p, top, low, _ in alone if low < 4]
    names = found["ids"] + [name for _, _, low, name in alone if low < 4]
    shapes_ = np.array([p for p, _ in mapped])
    tall = np.array([h for _, h in mapped], dtype=float)
    index = np.arange(len(mapped))
    area = sh.area(shapes_)*1e6
    x, y = sh.get_coordinates(sh.centroid(shapes_)).T
    # Beside the water a building of 600 square metres shows. Inland only the
    # largest do, except around the terminals.
    big = area > .1
    shapes_, tall, area, x, y, index = (v[big] for v in (shapes_, tall, area, x, y, index))
    away = shore_distance(sh.points(x, y), bay)
    least = np.interp(away, [0, 5, 15, 30, 60, 100, 200], [.55, .8, 1.45, 2.6, 4.2, 8, 12])
    # Far from every ferry only the largest show.
    ferry = sh.distance(sh.points(x, y), sh.MultiPoint([p[:2] for p in docks]))*1000
    least = np.where(ferry > 105, least*1.8, least)
    # The flats of Berkeley, Richmond, San Rafael and Vallejo fill in further back.
    for box, size in [((.118,-.150,.222,-.010), .58), ((-.055,.055,.03,.160), .45), ((-.445,.225,-.39,.28), .6),
                      ((-.105,.08,-.065,.125), .35), ((.19,.62,.255,.69), .3), ((-.42,.095,-.38,.16), .6), ((-.48,.0,-.43,.055), .6)]:
        least = np.where(sh.contains_xy(sh.box(*box), x, y), np.minimum(least, size), least)
    near = np.min([((x-a)/w)**2+((y-b)/h)**2 for a, b, w, h in DISTRICTS], axis=0)
    close = .33 + 1.7*near**2
    close = np.where((x > -.08) & (x < -.03) & (y > -.24) & (y < -.17), .22, close)
    close = np.where((x < -.24) & (y > -.14), .11+.19*near, close)
    close = np.where((x < -.176) & (y < -.24) & (y > -.45), .85+1.4*near, close)
    close = np.where(sh.distance(sh.points(x, y), SHUTTLE.union(ALAMEDA).union(LARKSPUR)) < .0075, np.minimum(close, .11), close)
    airport = (sh.contains_xy(sh.box(-.115,-.88,-.06,-.82), x, y)) | (sh.contains_xy(sh.box(.29,-.57,.335,-.5), x, y))
    close = np.where(airport, 1.8, close)
    least = np.where((near < 1) | airport, np.minimum(close, np.where(airport, 9, least)), least)
    # One with a mapped color or roof shows at less than half the size.
    least = np.where([names[i] in known for i in index], least*.4, least)
    chosen = np.flatnonzero((area > least) | ((tall >= 28) & (area > .15)))
    buildings = []
    for i in chosen:
        p = shapes_[i]
        # A tower keeps its corners.
        outline = corners(p, .00005 if tall[i] >= 40 else .00012 if near[i] < 1 else .0002)
        if not outline.is_valid or outline.is_empty or not allowed.contains(outline):
            continue
        parts = held.get(index[i])
        height = found["buildings"][index[i]][1] if index[i] < len(found["buildings"]) else tall[i]
        own = look(known, names[index[i]], outline, height or 12)
        buildings.append((ring(outline), float(tall[i]) or None, own, *([pieces(p, height, parts, known, own)] if parts else [])))
    print(len(buildings), "buildings,", sum(len(b) > 3 for b in buildings), "of them in",
          sum(len(b[3]) for b in buildings if len(b) > 3), "pieces,",
          sum(b[2] is not None for b in buildings), "with a mapped look", file=sys.stderr)

    # Pale paving. Main roads run everywhere, side streets near the terminals.
    dry = land.buffer(-.0003).difference(roads.buffer(.00005))
    *_, (main, wide), (side, narrow) = drawn(found)
    avenues = ribbon(main, wide, .00035)
    streets = ribbon(side, narrow, .00028)
    def paving(area):
        area = sh.make_valid(area.intersection(dry)).simplify(.00017)
        area = sh.union_all([p for p in sh.get_parts(area) if p.geom_type == "Polygon" and p.area > .0000003])
        return [[tuple(c) for c in sh.orient_polygons(t).exterior.coords[:3]]
                for t in sh.get_parts(sh.constrained_delaunay_triangles(area))]
    tooth = {"avenues": paving(avenues), "streets": paving(streets.difference(avenues))}

    # Drawn roads that leave the shore cross on a low deck. The long bridges
    # and the drawbridges are built by hand.
    spans = sh.union_all([sh.box(*b) for b in BRIDGES])
    ways = sh.union_all([ribbon(lines, width+(.0002 if width < .001 else -.0002), .0004) for lines, width in drawn(found)])
    decks = ways.intersection(sh.convex_hull(bay)).difference(land.buffer(-.0004)).difference(spans)
    # Leave out the slivers beside roads that only run along a shore.
    table = sh.convex_hull(land.union(bay)).buffer(-.0005)
    lines = [sh.line_merge(sh.union_all(lines, grid_size=.00003)).intersection(table) for lines, _ in drawn(found)]
    wet = sh.union_all([p for g in lines for p in sh.get_parts(g.difference(land)) if p.length > .0001])
    decks = [p for p in sh.get_parts(whole(decks, .0000001, .0001)) if p.intersects(wet)]
    # A drawn road never runs into the water.
    firm = sh.union_all([land, *(p.buffer(.0003) for p in decks), spans])
    lost = [p for g in lines for p in sh.get_parts(g.difference(firm)) if p.length > .0002]
    if lost:
        raise ValueError("Roads in the water at " + ", ".join(
            f"{p.centroid.x*1000:.1f} {p.centroid.y*1000:.1f} ({p.length*1000:.1f} mm)" for p in lost))
    # The middle of every drawn road, for web/test/bay-roads.test.ts.
    middles = [sh.get_coordinates(g).round(5).tolist() for g in sh.get_parts(sh.line_merge(
        sh.union_all(lines, grid_size=.00001)).simplify(.00004)) if g.length > .0003]
    return {"buildings": buildings, **tooth, "decks": [solid(p) for p in decks], "roads": middles,
            **waterfront(found, land, bay, docks)}


def solid(p):
    """A polygon as triangles for its top and rings for its sides."""
    p = sh.orient_polygons(p.simplify(.00003))
    def coords(ring): return [(round(x, 6), round(y, 6)) for x, y in ring.coords[:-1]]
    return {"top": [coords(t.exterior) for t in sh.get_parts(sh.constrained_delaunay_triangles(p))],
            "sides": [coords(r) for r in (p.exterior, *p.interiors)]}


def ashore(piers, land, blocked):
    """Join the docks to the land with gangways, and leave out what can't be.

    The shore is simplified, and set back west of Main Street, and the
    map draws many gangways as footpaths. So a mapped dock can stop short of it."""
    waiting = sh.get_parts(piers)
    gaps = sh.distance(waiting, land)
    joined, ways, lost = [], [], []
    while len(waiting):
        # Nearest first, so that each piece can lead on to the next.
        i = int(np.argmin(gaps))
        dock, gap = waiting[i], gaps[i]
        waiting, gaps = np.delete(waiting, i), np.delete(gaps, i)
        if gap > .00002:
            near = dock.envelope.buffer(.006)
            reached = sh.union_all([land.intersection(near), *(d for d in joined if d.intersects(near))])
            # From points along its edge, the shortest ways over that keep out of the ferries' berths.
            edge = sh.points(sh.get_coordinates(sh.segmentize(dock.boundary, .0004)))
            lines = sh.shortest_line(edge, reached)
            lines = lines[~sh.is_missing(lines) & ~sh.intersects(lines, blocked)]
            lines = lines[np.argsort(sh.length(lines), kind="stable")]
            if not len(lines) or sh.length(lines[0]) > (.0006 if dock.area < .0000003 else .0045):
                lost.append((dock.area*1e6, gap*1000, dock.centroid.coords[0]))
                continue
            chosen = [lines[0]]
            # A long marina has more than one way in.
            for line in lines:
                if sh.length(line) < 1.5*sh.length(lines[0])+.0003 and min(line.distance(c) for c in chosen) > .005:
                    chosen.append(line)
            for line in chosen:
                (ax, ay), (bx, by) = line.coords
                d = math.hypot(bx-ax, by-ay)
                u, v = (bx-ax)/d*.00012, (by-ay)/d*.00012
                ways.append(sh.LineString([(ax-u, ay-v), (bx+u, by+v)]).buffer(.00005, cap_style="flat"))
        joined.append(dock)
        gaps = np.minimum(gaps, sh.distance(waiting, dock))
    for area, gap, (x, y) in sorted(lost, reverse=True):
        if area > .2:
            print(f"left out {area:.2f} mm2, {gap:.1f} mm from the rest, at {x*1000:.1f} {y*1000:.1f}", file=sys.stderr)
    print(len(joined), "docks,", len(ways), "gangways added,", len(lost), "loose pieces left out", file=sys.stderr)
    return sh.union_all([*joined, *ways], grid_size=.000005), sh.union_all(ways)


def waterfront(found, land, bay, docks):
    """The mapped piers over the water, and small boats in the marinas."""
    # Ferries lie beside the floats that models.py builds.
    berths = sh.union_all([room for *_, room in docks])
    built = sh.union_all([sh.box(*b) for b in [(-.145,-.352,-.086,-.262), (-.319,-.246,-.307,-.24)]])
    built = built.difference(sh.box(-.0965, -.346, -.084, -.3325))   # South Beach Harbor
    # The finger piers of a marina are 2 metres wide, drawn as 3.
    piers = sh.union_all([g.buffer(.00002, join_style="mitre") for g in found["piers"]], grid_size=.000005)
    piers = piers.intersection(sh.convex_hull(bay)).difference(sh.union_all([land.buffer(-.0001), berths, built]))
    # Small ends that the berths cut off lead nowhere.
    piers = sh.union_all([p for p in sh.get_parts(piers)
                          if p.area > (.00000025 if p.distance(berths) < .00001 else .00000001)])
    piers, gangways = ashore(piers, land, berths.union(built))
    piers = piers.difference(land.buffer(-.0001))
    # Boats show in the marinas a rider can pass.
    routes = sh.MultiPoint([p[:2] for p in docks]).buffer(.05).union(sh.Point(.080, -.082).buffer(.012))
    unnamed = [(-.073, -.698), (-.061, -.699), (-.083, -.695), (-.069, -.659)]
    basins = sh.union_all([sh.Point(p).buffer(.009) for p in found["marinas"]+unnamed]).intersection(routes)
    keep_out = sh.union_all([berths.buffer(.0006), land.buffer(.00006)])
    sh.prepare(keep_out)
    rng = np.random.default_rng(5)
    boats, spots = [], []
    moored = piers.intersection(basins)
    # A pier over 10 metres wide is for ships.
    wharves = piers.buffer(-.00014, join_style="mitre").buffer(.000145, join_style="mitre").intersection(piers)
    wharves = sh.union_all([p for p in sh.get_parts(wharves) if p.area > .0000003], grid_size=.000005)
    floats = piers.difference(wharves, grid_size=.000005)
    wide = wharves.buffer(.0001).union(gangways.buffer(.00006))
    sh.prepare(wide)
    tree = sh.STRtree([piers]) if piers.is_empty else sh.STRtree(sh.get_parts(piers))
    taken = {}
    for ring in [r for p in sh.get_parts(moored) if p.geom_type == "Polygon"
                 for r in (sh.orient_polygons(p).exterior, *p.interiors)]:
        for (ax, ay), (bx, by) in zip(ring.coords, ring.coords[1:]):
            length = math.hypot(bx-ax, by-ay)
            if length < .00025:
                continue
            ux, uy = (bx-ax)/length, (by-ay)/length
            for i in range(int(length/.00026)):
                size = .00032 + .00018*rng.random()
                t = (i+.5)*.00026
                # Bow out, square to the pier.
                sx, sy = ax+ux*t+uy*.00003, ay+uy*t-ux*.00003
                hull = sh.LineString([(sx, sy), (sx+uy*size, sy-ux*size)]).buffer(.00006, cap_style="flat")
                if rng.random() > .62 or keep_out.intersects(hull) or wide.intersects(hull) or len(tree.query(hull, "intersects")):
                    continue
                cell = (round(sx/.0006), round(sy/.0006))
                around = [h for a in (-1,0,1) for b in (-1,0,1) for h in taken.get((cell[0]+a, cell[1]+b), [])]
                if any(hull.intersects(h) for h in around):
                    continue
                taken.setdefault(cell, []).append(hull)
                boats.append((round(sx+uy*size/2, 6), round(sy-ux*size/2, 6),
                              round(math.atan2(-ux, uy), 3), round(size, 6), bool(rng.random() < .55)))
    def pieces(shape):
        return [solid(p) for p in sh.get_parts(shape) if p.geom_type == "Polygon" and p.area > 1e-10]
    return {"piers": pieces(wharves), "floats": pieces(floats), "boats": boats}
