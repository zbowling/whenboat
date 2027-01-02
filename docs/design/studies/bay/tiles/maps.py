"""Downloads the maps: OpenStreetMap by county for roads, piers, parks and marshes, and each area's outlines and shores from Overture.
Usage: maps.py DATA [area ...]

osm-AREA.json has the roads, railways, piers, parks and marshes, houses-AREA.json the buildings, and places-AREA.json the shops,
parking areas and signals, each with its tags."""
import json, sys, time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import duckdb, osmium, requests
import frame as f

OVERTURE = "s3://overturemaps-us-west-2/release/2026-12-16.0/"
OSM = "https://download.openstreetmap.fr/extracts/north-america/us-west/california/"
COUNTIES = "san_francisco", "alameda", "contra_costa", "marin", "solano", "san_mateo"
KINDS = ("buildings", "building"), ("base", "water")
WORKS = "industrial", "railway", "port"
TRACKS = "subway", "funicular"
MUD = "tidalflat", "mud"  # wetlands that the tide covers
GREEN = "grass", "recreation_ground", "village_green", "meadow"


def county(data, name):
    path = data / f"{name}.osm.pbf"
    for wait in (0, 2, 10, 30, 60):
        if path.exists():
            break
        time.sleep(wait)
        answer = requests.get(f"{OSM}{name}-latest.osm.pbf", timeout=120)
        if answer.ok:
            path.write_bytes(answer.content)
    return path


def place(t):
    """A shop, a parking area or a signal, for what stands at the street."""
    return "shop" in t or "amenity" in t or "office" in t or t.get("highway") == "traffic_signals"


def places(path):
    for spot in osmium.FileProcessor(str(path), osmium.osm.NODE | osmium.osm.WAY).with_locations().with_filter(
            osmium.filter.KeyFilter("shop", "amenity", "office", "highway")):
        if place(spot.tags) and (spot.is_node() or spot.is_way() and "building" not in spot.tags):
            line = [spot.location] if spot.is_node() else [n.location for n in spot.nodes]
            line = [dict(lat=q.lat, lon=q.lon) for q in line if q.valid()]
            if line:
                yield dict(type="node" if spot.is_node() else "way", id=spot.id, tags=dict(spot.tags), geometry=line)


def viaduct(t):
    """BART's raised tracks, and its cable-drawn line to the airport."""
    return t.get("railway") in TRACKS and t.get("bridge", "no") != "no" and "service" not in t


def rail(t):
    """A railway line on the ground, without the tracks of a yard."""
    return t.get("railway") == "rail" and "service" not in t and t.get("bridge", "no") == t.get("tunnel", "no") == "no"


def wanted(t):
    return viaduct(t) or rail(t) or "highway" in t or "aeroway" in t or "building" in t or "leisure" in t or t.get("man_made") in ("pier", "breakwater") or t.get("landuse") in GREEN + WORKS or t.get("industrial") == "port"


def ways(path):
    """The ways this map draws, as Overpass writes them."""
    for way in osmium.FileProcessor(str(path), osmium.osm.NODE | osmium.osm.WAY).with_locations().with_filter(
            osmium.filter.KeyFilter("highway", "aeroway", "building", "leisure", "man_made", "landuse", "industrial", "railway")):
        if way.is_way() and wanted(way.tags):
            line = [dict(lat=n.lat, lon=n.lon) for n in way.nodes if n.location.valid()]
            if len(line) > 1:
                yield dict(type="way", id=way.id, tags=dict(way.tags), geometry=line)


def marshes(path):
    """Wetlands, islets and beaches. Large ones are mapped as many ways."""
    for q in osmium.FileProcessor(str(path)).with_areas(osmium.filter.KeyFilter("wetland", "place", "natural")).with_filter(osmium.filter.EntityFilter(osmium.osm.AREA)):
        if q.tags.get("natural") in ("wetland", "beach") or q.tags.get("place") == "islet":
            for n, ring in enumerate(q.outer_rings()):
                yield dict(type="area", id=f"{q.id}-{n}", tags=dict(q.tags), geometry=[dict(lat=p.lat, lon=p.lon) for p in ring])


def main(data, only=()):
    data.mkdir(parents=True, exist_ok=True)
    boxes = {}
    for area, spec in f.AREAS.items():
        if only and area not in only or (data / f"osm-{area}.json").exists():
            continue
        a, b, c, d = (v * f.SIDE * f.SCALE for v in spec["box"])
        boxes[area] = *f.degrees(a - 500, b - 500), *f.degrees(c + 500, d + 500)

    def overture(job):
        area, (theme, kind) = job
        west, south, east, north = boxes[area]
        extra = "is_underground, coalesce(height, 3.3 * num_floors) tall" if kind == "building" else "class"
        db = duckdb.connect()
        db.execute("INSTALL httpfs; LOAD httpfs; INSTALL spatial; LOAD spatial;"
                   "CREATE SECRET open (TYPE s3, PROVIDER config, KEY_ID '', SECRET '', REGION 'us-west-2')")
        db.execute(f"""COPY (SELECT id, {extra}, ST_AsText(geometry) wkt
            FROM read_parquet('{OVERTURE}theme={theme}/type={kind}/*', hive_partitioning=1)
            WHERE bbox.xmin < {east} AND bbox.xmax > {west} AND bbox.ymin < {north} AND bbox.ymax > {south})
            TO '{data}/{area}-{kind}.parquet'""")
    with ThreadPoolExecutor(6) as pool:
        files = list(pool.map(lambda n: county(data, n), COUNTIES if boxes else ()))
        list(pool.map(overture, [(area, kind) for area in boxes for kind in KINDS]))
    # A way on a county's border is in both.
    found = {area: {} for area in boxes}
    spots = {area: {} for area in boxes}
    for path in files:
        for into, things in ((found, ways(path)), (found, marshes(path)), (spots, places(path))):
            for x in things:
                lat, lon = ([p[k] for p in x["geometry"]] for k in ("lat", "lon"))
                for area, (west, south, east, north) in boxes.items():
                    if min(lon) < east and max(lon) > west and min(lat) < north and max(lat) > south:
                        into[area][x["type"], x["id"]] = x
    for area, some in found.items():
        (data / f"places-{area}.json").write_text(json.dumps(dict(elements=list(spots[area].values()))))
        houses = {k: w for k, w in some.items() if "building" in w["tags"] and "highway" not in w["tags"]}
        (data / f"houses-{area}.json").write_text(json.dumps(dict(elements=list(houses.values()))))
        (data / f"osm-{area}.json").write_text(json.dumps(dict(elements=[w for k, w in some.items() if k not in houses])))
        print(area, len(some), "ways", flush=True)


if __name__ == "__main__":
    main(Path(sys.argv[1]), sys.argv[2:])
