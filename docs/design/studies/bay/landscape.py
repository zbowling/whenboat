"""Generalize Protomaps road and land-use features for the miniature Bay."""
import shapely as sh
from shapely.geometry import shape

ROUTES = {"US 101", "I 80", "I 280", "I 580", "I 880", "I 980",
          "I 780", "CA 1", "CA 4", "CA 13", "CA 24", "CA 37", "CA 29"}
STREETS = {"Market Street", "Geary Boulevard", "Van Ness Avenue", "19th Avenue",
           "Bridgeway", "The Embarcadero", "Lombard Street", "Mission Street", "Broadway",
           "Telegraph Avenue", "San Pablo Avenue", "University Avenue",
           "International Boulevard", "Shattuck Avenue", "Park Street", "Otis Drive",
           "Tilden Way", "Fruitvale Avenue", "High Street", "Doolittle Drive",
           "Fernside Boulevard", "Encinal Avenue", "Central Avenue", "Lincoln Avenue",
           "Blanding Avenue", "Santa Clara Avenue", "Park Street Bridge",
           "Webster Street", "Main Street", "Wilma Chan Way", "Harrison Street",
           "Ralph Appezzato Memorial Parkway", "Atlantic Avenue", "Willie Stargell Avenue"}
CITY = {"residential", "industrial", "commercial", "retail", "university",
        "school", "college", "hospital", "railway", "aerodrome"}
WOODS = {"wood", "forest"}
PARKS = {"park", "nature_reserve", "national_park", "golf_course", "protected_area"}


def patches(features, gap, minimum):
    # Close narrow gaps between blocks, then keep broad areas of one color.
    mass = sh.union_all(features, grid_size=.0001)
    mass = mass.buffer(gap, quad_segs=2).buffer(-gap*.8, quad_segs=2)
    return sh.union_all([sh.Polygon(p.exterior) for p in sh.get_parts(mass)
                         if p.area > minimum]).simplify(.003)


def landscape(tiles):
    urban, forest, parks, highways, streets = [], [], [], [], []
    for layers, clip in tiles:
        for feature in layers.get("landuse", {}).get("features", []):
            kind = feature["properties"]["kind"]
            if kind not in CITY | WOODS | PARKS or "Polygon" not in feature["geometry"]["type"]:
                continue
            region = sh.make_valid(shape(feature["geometry"])).intersection(clip)
            if region.area > .000006:
                group = urban if kind in CITY else forest if kind in WOODS else parks
                group.append(region)
        for feature in layers.get("roads", {}).get("features", []):
            props = feature["properties"]
            if props.get("is_link") or props.get("is_tunnel") or props["kind"] not in ("highway", "major_road"):
                continue
            if ROUTES.intersection(props.get("ref", "").split(";")):
                group = highways
            elif props.get("name") in STREETS:
                group = streets
            else:
                continue
            group.append(shape(feature["geometry"]).intersection(clip))

    def ribbon(lines, width):
        paths = sh.line_merge(sh.union_all(lines, grid_size=.00005)).simplify(.00048 if width<.001 else .0012)
        return paths.buffer(width/2, quad_segs=2).simplify(.00018)

    roads = ribbon(highways, .00165).union(ribbon(streets, .00085))
    woods = patches(forest, .005, .00019)
    # Join downtown blocks across streets and unclassified lots. Keep
    # Golden Gate Park and the Presidio legible from across the table.
    downtown = sh.union_all([
        sh.Polygon([(-.405,-.25),(-.09,-.24),(-.081,-.401),(-.38,-.51)]),
        sh.Polygon([(.06,-.20),(.24,-.23),(.35,-.36),(.205,-.49),(.079,-.367)]),
    ])
    gate_park = sh.Polygon([(-.393,-.389),(-.2525,-.3816),(-.2525,-.357),(-.393,-.366)])
    presidio = sh.Polygon([(-.342,-.302),(-.318,-.238),(-.253,-.25),(-.25,-.298)])
    green = patches(parks, .005, .00045).union(woods).union(gate_park).union(presidio)
    campus = sh.Point(.226,-.055).buffer(.019, quad_segs=3)
    alamo = sh.box(-.216,-.36,-.204,-.345)
    green = green.union(campus).union(alamo).buffer(.003).buffer(-.003).simplify(.002)
    city = patches(urban, .014, .00055).union(downtown).simplify(.002)
    return roads, city, green, woods


# The downtown street grids and waterfronts are level on the table.
# Keep adjoining blocks together. Thin out the smaller footprints toward
# the edge of each district, where only the larger buildings read clearly.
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
]


def city_detail(tiles, land, roads):
    districts = [sh.affinity.scale(sh.Point(x,y).buffer(1), w, h)
                 for x,y,w,h in DISTRICTS]
    region = sh.union_all(districts).intersection(land.buffer(-.00035))
    grid_area = sh.union_all([
        sh.box(-.406,.156,-.373,.18), sh.box(-.274,-.058,-.245,-.042),
        sh.box(.34,-.45,.39,-.405), sh.box(-.072,-.239,-.029,-.175),
        sh.box(-.222,-.393,-.078,-.252), sh.box(-.334,-.122,-.301,-.06), sh.box(.102,-.31,.258,-.208),
        sh.Polygon([(.103,-.306),(.215,-.301),(.335,-.36),(.319,-.452),
                    (.246,-.453),(.105,-.373)]),
    ]).intersection(land.buffer(-.0003))
    # Custom models have larger footprints than the source buildings.
    reserved = sh.union_all([sh.box(*b) for b in [
        (.356,-.435,.3615,-.429), (.3605,-.432,.369,-.423),
        (-.39,.167,-.385,.17), (-.261,-.054,-.257,-.0523),
        (-.054,-.227,-.049,-.223), (-.046,-.223,-.036,-.215),
        (-.131,-.295,-.1265,-.2908), (-.1167,-.312,-.1123,-.3075),
        (.1926,-.270,.195,-.2675), (-.2035,-.354,-.1995,-.3485),
        (-.084,-.849,-.081,-.845), (.311,-.529,.314,-.525),
        (-.1378,-.2723,-.1346,-.2691), (-.109,-.295,-.1035,-.289),
        (-.1005,-.3485,-.092,-.341), (-.094,-.380,-.0887,-.375),
        (.152,-.294,.181,-.289), (.155,-.31,.177,-.305), (.134,-.312,.138,-.309), (.173,-.319,.181,-.312),
        (.185,-.293,.194,-.286), (.102,-.291,.135,-.284),
        (.045,-.353,.113,-.304), (.185,-.324,.192,-.320),
    ]])
    allowed = region.difference(roads.buffer(.00012)).difference(reserved)
    sh.prepare(allowed)
    parts, streets = {}, []
    for layers, clip in tiles:
        if not region.intersects(clip) and not grid_area.intersects(clip):
            continue
        for feature in layers.get("buildings", {}).get("features", []):
            props = feature["properties"]
            if props["kind"] != "building":
                continue
            g = shape(feature["geometry"])
            if g.area < .00000008 or not region.intersects(g):
                continue
            g = sh.make_valid(g).intersection(clip)
            if g.area:
                parts.setdefault(feature["id"], (props.get("height"), []))[1].append(g)
        for feature in layers.get("roads", {}).get("features", []):
            props = feature["properties"]
            if (props["kind"] in ("major_road", "minor_road") and "name" in props
                    and props.get("kind_detail") != "service" and not props.get("is_tunnel")):
                streets.append(shape(feature["geometry"]).intersection(clip))
    buildings = []
    for height, pieces in parts.values():
        for p in sh.get_parts(sh.union_all(pieces)):
            if p.area < .000000105 or not allowed.contains(p):
                continue
            x,y = p.centroid.coords[0]
            radius = min(((x-a)/w)**2+((y-b)/h)**2 for a,b,w,h in DISTRICTS)
            minimum = .30 + 1.55*radius**2
            if -.08 < x < -.03 and -.24 < y < -.17:
                minimum = .22
            elif x < -.24 and y > -.14:
                minimum = .11 + .19*radius
            elif y < -.45:
                minimum = 1.8
            elif x < -.176:
                minimum = .85 + 1.4*radius
            if p.area < minimum*1e-6 and (height or 0) < 40:
                continue
            outline = sh.Polygon(p.exterior).simplify(.00019)
            if not allowed.contains(outline):
                continue
            ring = list(sh.orient_polygons(outline).exterior.coords)[:-1]
            buildings.append((ring, height))
    # Merge the street lines at junctions before laying the pale paving.
    grid = sh.line_merge(sh.union_all(streets, grid_size=.00003)).simplify(.00028)
    grid = grid.buffer(.00020, quad_segs=1).intersection(grid_area).difference(roads)
    paving = sh.constrained_delaunay_triangles(grid.simplify(.00012))
    return {"buildings": buildings,
            "streets": [list(sh.orient_polygons(p).exterior.coords)[:3] for p in sh.get_parts(paving)]}
