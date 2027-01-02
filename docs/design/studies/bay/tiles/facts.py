"""What OpenStreetMap says of each area's buildings, shops, parking, signals, stops and crossings, from its counties' extracts.
Usage: facts.py DATA"""
import json, sys
from pathlib import Path
import osmium, requests
import frame as f

EXTRACTS = "https://download.openstreetmap.fr/extracts/north-america/us-west/california/"
COUNTIES = dict(ti=["san_francisco"], sf=["san_francisco", "san_mateo"], al=["alameda"], ok=["alameda", "contra_costa"], bf=["alameda"],
                by=["alameda", "contra_costa"], ri=["alameda", "contra_costa"],
                mn=["marin"], mi=["marin"], bi=["contra_costa"], rr=["contra_costa", "marin", "san_francisco"], az=["san_francisco"], va=["solano"])
PLACES = "shop", "amenity", "office", "tourism", "leisure", "craft", "healthcare"
CONTROL = "traffic_signals", "stop", "crossing"


def read(path, west, south, east, north, out):
    def here(p):
        return west < p[0] < east and south < p[1] < north
    for o in osmium.FileProcessor(str(path)).with_locations().with_areas():
        t = o.tags
        if o.is_node():
            at = o.location.lon, o.location.lat
            if len(t) and here(at):
                if t.get("highway") in CONTROL:
                    out["control"].append([dict(t), *at])
                elif any(k in t for k in PLACES):
                    out["points"].append([dict(t), *at])
        elif o.is_area():
            building = t.get("building", "no") != "no"
            if not building and not (t.get("amenity") == "parking" and t.get("parking", "surface") == "surface"):
                continue
            for r in o.outer_rings():
                rings = [[(p.lon, p.lat) for p in q] for q in (r, *o.inner_rings(r))]
                if here(rings[0][0]):
                    out["buildings" if building else "parking"].append(dict(tags=dict(t), rings=rings, way=o.orig_id() if o.from_way() else 0))


def main(data):
    data.mkdir(parents=True, exist_ok=True)
    for area, spec in f.AREAS.items():
        a, b, c, d = (v * f.SIDE * f.SCALE for v in spec["box"])
        box = *f.degrees(a - 200, b - 200), *f.degrees(c + 200, d + 200)
        out = dict(buildings=[], points=[], control=[], parking=[])
        for county in COUNTIES[area]:
            file = data / f"{county}.osm.pbf"
            if not file.exists():
                answer = requests.get(f"{EXTRACTS}{county}-latest.osm.pbf", timeout=300)
                answer.raise_for_status()
                file.write_bytes(answer.content)
            read(file, *box, out)
        (data / f"facts-{area}.json").write_text(json.dumps(out))
        print(area, {k: len(v) for k, v in out.items()}, flush=True)


if __name__ == "__main__":
    main(Path(sys.argv[1]))
