"""Sorts a map's buildings by how much detail each is worth, so that drawing time goes where people know the place.

levels.py WORK AREA [longitude,latitude,longitude,latitude]

Prints how many buildings of the area, or of a box in it, are `drawn`, `simple` and `template`, and writes each with its reason to
WORK/data/levels-AREA.json. The levels and what each asks for are in README.md. A reader's own choice goes in FIRST, by OpenStreetMap way."""
import json, sys
from collections import Counter
from pathlib import Path
import numpy as np, shapely as sh

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
import frame as f

MAIN = {"Park Street", "Webster Street"}   # every building on these is drawn
REACH = 26                                 # metres from the middle of such a street to a building on it
BIG = 2200                                 # square metres of a store that is only drawn to be recognized
KINDS = {"church", "cathedral", "chapel", "synagogue", "temple", "mosque", "school", "civic", "public", "government", "train_station", "fire_station"}
PLACES = {"place_of_worship", "school", "library", "townhall", "fire_station", "theatre", "cinema", "courthouse", "post_office", "museum", "arts_centre"}
FIRST = {}


def level(tags, ground, main):
    if main and ground > 60:
        return "drawn", f"on {main}"
    if "ref:nrhp" in tags or tags.get("heritage"):
        return "drawn", "on a historic register"
    if tags.get("building") in KINDS or tags.get("amenity") in PLACES or tags.get("tourism") == "museum" or tags.get("office") == "government":
        return ("drawn", "a public building") if ground > 120 else ("template", "a small building of a public place")
    if ("shop" in tags or tags.get("building") in ("retail", "commercial", "supermarket", "warehouse")) and ground > BIG:
        return "simple", "a large store"
    return "template", "an ordinary building"


def main(work, area, box=None):
    data = Path(work) / "data"
    ways = json.loads((data / f"osm-{area}.json").read_text())["elements"]
    streets = {}
    for w in ways:
        if w["tags"].get("name") in MAIN and "highway" in w["tags"] and len(w.get("geometry", [])) > 1:
            lon, lat = (np.array([p[k] for p in w["geometry"]]) for k in ("lon", "lat"))
            streets.setdefault(w["tags"]["name"], []).append(sh.LineString(np.column_stack(f.table(lon, lat))))
    near = {n: sh.unary_union(s).buffer(REACH) for n, s in streets.items()}
    out = []
    edge = [float(v) for v in box.split(",")] if box else None
    for b in json.loads((data / f"facts-{area}.json").read_text())["buildings"]:
        ring = np.array(b["rings"][0])
        lon, lat = ring.mean(0)
        if len(ring) < 4:
            continue
        shape = sh.Polygon(np.column_stack(f.table(*ring.T)))
        on = next((n for n, a in near.items() if a.intersects(shape)), None)
        kind, why = FIRST.get(b["way"]) or level(b["tags"], shape.area, on)
        out.append(dict(way=b["way"], at=[round(float(lon), 6), round(float(lat), 6)], name=b["tags"].get("name", ""), ground=round(shape.area), level=kind, why=why))
    (data / f"levels-{area}.json").write_text(json.dumps(out))  # all of them: plan.py reads it for the whole area
    out = [o for o in out if not edge or edge[0] < o["at"][0] < edge[2] and edge[1] < o["at"][1] < edge[3]]
    for (kind, why), n in Counter((o["level"], o["why"]) for o in out).most_common():
        print(f"{n:6}  {kind:9} {why}")


if __name__ == "__main__":
    if len(sys.argv) not in (3, 4):
        sys.exit(__doc__)
    main(*sys.argv[1:])
