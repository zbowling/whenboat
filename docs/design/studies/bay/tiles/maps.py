"""Downloads the maps: OpenStreetMap by county for roads, piers and parks, and each area's outlines and shores from Overture.
Usage: maps.py DATA [area ...]

osm-AREA.json has the roads, piers and parks, and houses-AREA.json the buildings, each with its tags."""
import json, sys, time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import duckdb, osmium, requests
import frame as f

OVERTURE = "s3://overturemaps-us-west-2/release/2026-12-16.0/"
OSM = "https://download.openstreetmap.fr/extracts/north-america/us-west/california/"
COUNTIES = "san_francisco", "alameda", "contra_costa", "marin", "solano", "san_mateo"
KINDS = ("buildings", "building"), ("base", "water")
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


def wanted(t):
    return "highway" in t or "building" in t or "leisure" in t or t.get("man_made") in ("pier", "breakwater") or t.get("landuse") in GREEN


def ways(path):
    """The ways this map draws, as Overpass writes them."""
    for way in osmium.FileProcessor(str(path), osmium.osm.NODE | osmium.osm.WAY).with_locations().with_filter(
            osmium.filter.KeyFilter("highway", "building", "leisure", "man_made", "landuse")):
        if way.is_way() and wanted(way.tags):
            line = [dict(lat=n.lat, lon=n.lon) for n in way.nodes if n.location.valid()]
            if len(line) > 1:
                yield dict(type="way", id=way.id, tags=dict(way.tags), geometry=line)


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
    for path in files:
        for way in ways(path):
            lat, lon = ([p[k] for p in way["geometry"]] for k in ("lat", "lon"))
            for area, (west, south, east, north) in boxes.items():
                if min(lon) < east and max(lon) > west and min(lat) < north and max(lat) > south:
                    found[area][way["id"]] = way
    for area, some in found.items():
        houses = {k: w for k, w in some.items() if "building" in w["tags"] and "highway" not in w["tags"]}
        (data / f"houses-{area}.json").write_text(json.dumps(dict(elements=list(houses.values()))))
        (data / f"osm-{area}.json").write_text(json.dumps(dict(elements=[w for k, w in some.items() if k not in houses])))
        print(area, len(some), "ways", flush=True)


if __name__ == "__main__":
    main(Path(sys.argv[1]), sys.argv[2:])
