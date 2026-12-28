"""Downloads each area's maps: outlines and shores from Overture, roads, piers and parks from OpenStreetMap.
Usage: maps.py DATA"""
import json, sys, time
from pathlib import Path
import duckdb, requests
import frame as f

OVERTURE = "s3://overturemaps-us-west-2/release/2026-12-16.0/"
OVERPASS = "https://overpass.kumi.systems/api/interpreter"
KINDS = ("buildings", "building"), ("base", "water")
WAYS = '["highway"]', '["man_made"~"^(pier|breakwater)$"]', '["leisure"]', '["landuse"~"^(grass|recreation_ground|village_green|meadow)$"]'


def main(data):
    data.mkdir(parents=True, exist_ok=True)
    db = duckdb.connect()
    db.execute("INSTALL httpfs; LOAD httpfs; INSTALL spatial; LOAD spatial;"
               "CREATE SECRET open (TYPE s3, PROVIDER config, KEY_ID '', SECRET '', REGION 'us-west-2')")
    for area, spec in f.AREAS.items():
        a, b, c, d = (v * f.SIDE * f.SCALE for v in spec["box"])
        (west, south), (east, north) = f.degrees(a - 500, b - 500), f.degrees(c + 500, d + 500)
        for theme, kind in KINDS:
            extra = "is_underground" if kind == "building" else "class"
            db.execute(f"""COPY (SELECT id, {extra}, ST_AsText(geometry) wkt
                FROM read_parquet('{OVERTURE}theme={theme}/type={kind}/*', hive_partitioning=1)
                WHERE bbox.xmin < {east} AND bbox.xmax > {west} AND bbox.ymin < {north} AND bbox.ymax > {south})
                TO '{data}/{area}-{kind}.parquet'""")
        box = f"({south},{west},{north},{east})"
        ask = "[out:json][timeout:170];(" + "".join(f"way{w}{box};" for w in WAYS) + ");out tags geom;"
        for wait in (30, 60, 120, 0):
            answer = requests.post(OVERPASS, data={"data": ask}, timeout=200)
            if answer.status_code not in (429, 504) or not wait:
                break
            time.sleep(wait)
        answer.raise_for_status()
        (data / f"osm-{area}.json").write_text(json.dumps(answer.json()))
        print(area, len(answer.json()["elements"]), "ways", flush=True)


if __name__ == "__main__":
    main(Path(sys.argv[1]))
