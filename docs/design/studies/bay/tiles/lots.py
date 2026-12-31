"""The lots under the map, and what they are used for, for facades.py: `python3 lots.py FOLDER`.

FOLDER has what each county publishes, without names or addresses:
    sf.json, roll.json   data.sfgov.org acdm-wktn (lots) and wv5m-vpq2 (the assessor's roll)
    survey.json          the styles in the South Mission Historic Resource Survey's table
    ac.json              Alameda County's Parcels layer: APN, UseCode
    cc.json              Contra Costa County's assessment parcels: APN, USE_CODE, Description, YR_BUILT
    so.json              Solano County's parcels: usecode, use_desc, yrbuilt, stories
    mn.json              Marin County's parcels, which have only their shapes
"""
import json
import pickle
import sys
from pathlib import Path

import numpy as np
import shapely as sh
from shapely.geometry import shape

SURVEYED = {"Stick/Eastlake": "stick", "Italianate": "italianate", "Queen Anne": "queenanne", "Edwardian": "edwardian",
            "Classical Revival": "edwardian", "Mediterranean Revival": "stucco", "Mission Revival": "stucco",
            "Spanish Colonial Revival": "stucco", "French Provincial": "stucco", "Modern": "modern", "International": "modern",
            "Craftsman": "bungalow", "Shingle": "bungalow"}
WORDS = [("shop", ("store", "retail", "restaurant", "mixed use", "shopping", "commercial st", "lounge", "fast food")),
         ("brick", ("industrial", "warehous", "garage", "auto", "service station", "manufactur", "boat")),
         ("office", ("office", "hotel", "bank")),
         ("civic", ("church", "school", "theat", "hospital", "public", "government", "religious")),
         ("flats", ("flat", "duplex", "triplex", "fourplex", "2 or more residences", "multiple residences")),
         ("homes", ("apartment", "condominium", "multiple residential", "live/work", "townhouse")),
         ("house", ("dwelling", "single family", "duet", "house"))]


def number(v):
    try:
        return float(v)
    except (TypeError, ValueError):
        return 0.


def told(text):
    text = (text or "").lower()
    return next((use for use, words in WORDS if any(w in text for w in words)), "other")


def alameda(code):
    c = int(number(code))
    return ("civic" if 300 <= c <= 500 or 6000 <= c < 7000 else "house" if 1000 <= c < 2000 else "flats" if 2100 <= c < 3000
            else "shop" if 3100 <= c < 3300 or 3400 <= c < 4000 else "brick" if c == 3300 or 4000 <= c < 6000
            else "homes" if 7000 <= c < 9000 else "office" if c >= 9000 else "other")


if __name__ == "__main__":
    folder = Path(sys.argv[1])
    read = lambda name: json.load(open(folder / f"{name}.json"))
    roll = {}
    for r in read("roll"):
        roll[r["block"].strip() + r["lot"].strip()] = r
    styles = {s["id"]: SURVEYED[s["style"]] for s in read("survey") if s["style"] in SURVEYED}
    lots, shapes = [], []
    for county in ("sf", "ac", "cc", "so", "mn"):
        for r in read(county):
            g = shape(r["shape"])
            if g.is_empty:
                continue
            g = sh.transform(g, lambda p: np.stack([(p[:, 0] + 122.35) * 2.44, (37.89 - p[:, 1]) * 3.09], 1) * 36000).buffer(0)
            if g.area < 8:
                continue
            x, y = np.asarray(g.minimum_rotated_rectangle.exterior.coords)[:3].T
            size = sorted(np.hypot(np.diff(x), np.diff(y)))
            lot = dict(id=str(r["id"]), county=county, use="other", year=0, floors=0, units=0, space=0, size=size, ground=g.area)
            if county == "sf" and (a := roll.get(r["id"])):
                lot.update(use=told(a.get("property_class_code_definition")), year=number(a.get("year_property_built")),
                           floors=number(a.get("number_of_stories")), units=number(a.get("number_of_units")), space=number(a.get("property_area")))
                if r["id"] in styles:
                    lot["style"] = styles[r["id"]]
            elif county == "ac":
                lot["use"] = alameda(r["use"])
            elif county == "cc":
                lot.update(use=told(r["description"]), year=number(r["yr_built"]))
            elif county == "so":
                lot.update(use=told(r["use_desc"]), year=number(r["yrbuilt"]), floors=number(r["stories"]))
            lots.append(lot), shapes.append(g)
    pickle.dump(dict(lots=lots, shapes=np.array(shapes)), open(folder / "lots.pkl", "wb"))
    print(len(lots), "lots")
