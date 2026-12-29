"""Gives every triangle of bay.glb to the tile that replaces it, and cuts the ones that cross a tile's edge.
Usage: split.py bay.glb TILES OUT

OUT/split.bin: for each layer of the map in turn, two bytes for each of its triangles, the tile's number, or 65534 for one
that no tile replaces, or 65535 for one that is cut. Then the cut pieces, 32 bytes each: the triangle's number in its layer,
the tile in two bytes, the layer, a spare byte, and x and z of three corners."""
import json, math, struct, sys
from pathlib import Path
import mapbox_earcut, numpy as np, shapely as sh
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
import crossings, frame

NONE, CUT = 65534, 65535
# The water is at 0, and stays.
WATER = .00004
# A ship is no longer than this, and a building or a boat is shorter than THING: one tile replaces it whole, or none does.
SHIP, THING = .009, .004
# A marina's floats are one piece, however long, with a top no higher than this.
FLOATS = .0001
# The paint of the roads and bridges, as bay.glb has it.
ROADS = (39572, 42690, 43606), (59287, 59840, 57646), (55500, 57646, 57105), (24990, 29542, 32567), (32567, 39138, 41337)


def layers(path):
    data = path.read_bytes()
    size = struct.unpack_from("<I", data, 12)[0]
    doc = json.loads(data[20:20+size])

    def read(index):
        a = doc["accessors"][index]
        view = doc["bufferViews"][a["bufferView"]]
        kind = {5126: "f4", 5125: "u4", 5123: "u2"}[a["componentType"]]
        start = 28 + size + view.get("byteOffset", 0) + a.get("byteOffset", 0)
        wide = 3 if a["type"] == "VEC3" else 1
        return np.frombuffer(data, kind, a["count"] * wide, start).reshape(-1, wide)
    for node in doc["nodes"]:
        if "mesh" in node:
            primitives = doc["meshes"][node["mesh"]]["primitives"]
            assert len(primitives) == 1 and not {"matrix", "translation", "rotation", "scale"} & node.keys()
            p = primitives[0]
            yield node["name"], read(p["attributes"]["POSITION"]).astype("f8")[read(p["indices"]).ravel()].reshape(-1, 3, 3)


def paved(path, name):
    """Which triangles of a layer are painted like a road."""
    data = path.read_bytes()
    size = struct.unpack_from("<I", data, 12)[0]
    doc = json.loads(data[20:20+size])
    p = next(doc["meshes"][n["mesh"]]["primitives"][0] for n in doc["nodes"] if n["name"] == name)
    color, index = (doc["accessors"][k] for k in (p["attributes"]["COLOR_0"], p["indices"]))
    assert color["componentType"] == 5123
    view, other = (doc["bufferViews"][a["bufferView"]] for a in (color, index))
    wide = 4 if color["type"] == "VEC4" else 3
    step = view.get("byteStride", 2 * wide)
    raw = np.frombuffer(data, "u1", color["count"] * step, 28 + size + view.get("byteOffset", 0) + color.get("byteOffset", 0))
    first = np.frombuffer(data, {5125: "u4", 5123: "u2"}[index["componentType"]], index["count"],
                          28 + size + other.get("byteOffset", 0) + index.get("byteOffset", 0))[::3]
    found = raw.reshape(-1, step)[:, :6].copy().view("u2")[first].astype(int)
    return (abs(found[:, None] - np.array(ROADS)) < 40).all(2).any(1)


def pieces_of(tri):
    """The connected piece each triangle is in, and each piece's box: its lowest and highest corner."""
    thing = crossings.parts(tri)
    low = np.full((thing.max() + 1, 3), 9.)
    high = -low
    np.minimum.at(low, thing, tri.min(1))
    np.maximum.at(high, thing, tri.max(1))
    return thing, low, high


def afloat(low, high):
    """Whether each piece is a marina's floats."""
    return (low[:, 1] > -.0001) & (low[:, 1] < 0) & (high[:, 1] < FLOATS)


def redrawn(low, high):
    """Whether each piece is an old dock of a marina that tiles draw from the map."""
    middle = (low + high) / 2
    marinas = sh.union_all([sh.box(*q) for q in frame.MARINAS])
    pile = (high - low)[:, [0, 2]].max(1) < .0003
    return ((low[:, 1] > -.0005) | pile) & (high[:, 1] < .0004) & (low[:, 1] < .00014) & sh.contains_xy(marinas, middle[:, 0], -middle[:, 2])


def standing(found, models, ashore):
    """For each layer, whether each triangle is part of a thing that stays whole: a ship, a boat, a marina's dock or a pier
    that mostly lies off the new shore, with all that stands on it."""
    sizes = [len(low) for _, low, _ in found]
    low, high = (np.concatenate([k[n] for k in found]) for n in (1, 2))
    # The ground, long roads and the bridges that tiles draw are no such thing.
    foot, top, middle = low[:, 1], high[:, 1], (low + high) / 2
    small = ((high - low)[:, [0, 2]].max(1) < SHIP) | afloat(low, high)
    spans = sh.union_all([sh.LineString(b["ends"]).buffer(.0022) for b in frame.CROSSINGS.values()])
    small &= ~sh.contains_xy(spans, middle[:, 0], -middle[:, 2])
    off = np.concatenate([np.bincount(t, sh.contains_xy(ashore, *m)) < .5 * np.bincount(t) for t, m in
                          ((t, (tri.mean(1)[:, 0], -tri.mean(1)[:, 2])) for (t, _, _), tri in zip(found, models))])
    # Hulls and docks stand in the water, and floats and the decks of piers just above it, lower than any bank.
    seed = small & off & (foot > -.0005) & ((foot < .00002) | (foot < .00014) & (top < .0003))
    out = np.zeros(len(low), bool)
    for start, able in ((seed, small & off),):
        # All that touches it, one piece on another.
        some = np.flatnonzero(able | start)
        gap = .00003
        tree = sh.STRtree(sh.box(low[some, 0] - gap, low[some, 2] - gap, high[some, 0] + gap, high[some, 2] + gap))
        a, b = tree.query(tree.geometries, "intersects")
        touch = (low[some[a], 1] < high[some[b], 1] + gap) & (low[some[b], 1] < high[some[a], 1] + gap)
        group = connected_components(coo_matrix((np.ones(touch.sum()), (a[touch], b[touch])), (len(some),) * 2), False)[1]
        out[some[np.bincount(group, start[some])[group] > 0]] = True
    return [k[t] for k, (t, _, _) in zip(np.split(out, np.cumsum(sizes)[:-1]), found)]


def island(tri):
    """Which triangles are the ground of the land that `frame.HILL` is part of, without the bridge and the walls of its tunnel."""
    plan = np.stack([tri[..., 0], -tri[..., 2]], -1)
    west, south, east, north = frame.HILL
    middle = plan.mean(1)
    here = np.flatnonzero((middle[:, 0] > west) & (middle[:, 0] < east) & (middle[:, 1] > south) & (middle[:, 1] < north))
    a, b = plan[here, 1] - plan[here, 0], plan[here, 2] - plan[here, 0]
    thing = crossings.parts(tri)
    return thing == np.bincount(thing[here], abs(a[:, 0] * b[:, 1] - a[:, 1] * b[:, 0])).argmax()


def pieces(q):
    for part in sh.get_parts(q):
        if part.geom_type == "Polygon" and part.area > 1e-11:
            rings = [np.asarray(r.coords)[:-1] for r in (part.exterior, *part.interiors)]
            v = np.concatenate(rings)
            i = mapbox_earcut.triangulate_float64(v, np.cumsum([len(r) for r in rings]).astype("u4"))
            yield from v[i].reshape(-1, 3, 2)


def main(model, folder, out):
    tiles = [json.loads(p.read_text()) for p in sorted(folder.glob("*.json"))]
    assert len(tiles) < NONE

    def region(rings):
        a = sh.Polygon()
        for ring in rings:
            a = a.symmetric_difference(sh.Polygon(ring))
        return a
    areas, roads = ([region(t.get(k, [])) for t in tiles] for k in ("cut", "roads"))
    ashore = sh.union_all([sh.MultiPolygon([sh.Polygon(r) for r in t["land"]]).buffer(0) for t in tiles])
    sh.prepare(ashore)
    # The bridge hangs over the new ground.
    bridge = sh.LineString(frame.BRIDGE).buffer(frame.BRIDGE_HALF + .0004, cap_style="flat")
    over = [a.difference(bridge) if a.intersects(bridge) else a for a in areas]
    body, extra, order = b"", [], []
    every = list(layers(model))
    found = [pieces_of(tri) for _, tri in every]
    solid = [n for n, (name, _) in enumerate(every) if name != "trees"]
    stays = dict(zip(solid, standing([found[n] for n in solid], [every[n][1] for n in solid], ashore)))
    twice = {n: redrawn(*found[n][1:])[found[n][0]] for n in solid}
    for number, (name, tri) in enumerate(every):
        plan = np.stack([tri[..., 0], -tri[..., 2]], -1)
        owner = np.full(len(tri), NONE, "<u2")
        raised = tri[..., 1].max(1) > WATER
        if name == crossings.LAYER:
            # A tile draws the whole of a bridge whose middle it holds.
            for bridge in frame.CROSSINGS.values():
                x, y = crossings.middle(bridge)
                for n, t in enumerate(tiles):
                    if max(abs(t["at"][0] - x), abs(-t["at"][1] - y)) < frame.SIDE / 2:
                        chosen = crossings.pick(bridge, tri)
                        owner[chosen] = n
                        raised &= ~chosen
        if name != "trees":
            raised &= ~stays[number]
            for x, y, turn in frame.SHIPS:
                away = (plan - (x, y)) @ [[math.cos(turn), -math.sin(turn)], [math.sin(turn), math.cos(turn)]]
                raised &= ~(abs(away) < frame.SHIP).all((1, 2))
            for x, y, turn, *half in frame.ANEW:
                away = (plan - (x, y)) @ [[math.cos(turn), -math.sin(turn)], [math.sin(turn), math.cos(turn)]]
                gone = (abs(away) < half).all((1, 2)) & (tri[..., 1].max(1) > .001)
                for n, t in enumerate(tiles):
                    if max(abs(t["at"][0] - x), abs(-t["at"][1] - y)) < frame.SIDE / 2:
                        owner[gone] = n
                raised &= ~gone
            # The tile around an old dock takes it away.
            thing, low, high = found[number]
            middle = (low + high)[thing] / 2
            for n, t in enumerate(tiles):
                owner[twice[number] & (abs(middle[:, [0, 2]] - t["at"]).max(1) < frame.SIDE / 2)] = n
            raised &= ~twice[number]
        if name == "bay":
            raised &= ~frame.on_hill(*(plan.mean(1) * frame.SCALE).T) | island(tri)
        # The old roads and bridges, wherever they are, but not the ground.
        road = paved(model, name) & ~twice[number] & (tri[..., 1].max(1) > WATER) if name in ("bay", "blocks") else np.zeros(len(tri), bool)
        if name == crossings.LAYER:
            road &= owner == NONE
        if name == "bay":
            thing = found[number][0]
            size = np.bincount(thing, sh.area(sh.polygons(np.concatenate([plan, plan[:, :1]], 1))))
            road &= (size[thing] < 1e-4) & ~frame.on_hill(*(plan.mean(1) * frame.SCALE).T)
        hangs = (tri[..., 1].max(1) > .0011) & (name == "bay")
        if name == "bay":
            hangs &= ~island(tri)
        low, high = plan.min(1), plan.max(1)
        cut = {}
        jobs = [(n, a, raised) for n, a in enumerate(areas) if a is over[n]] + [
            (n, a, raised & (hangs == h)) for n in range(len(areas)) if areas[n] is not over[n] for a, h in ((areas[n], False), (over[n], True))]
        # Where a tile takes old roads from further away, they are cut there and not at its own edge.
        far = [(n, a) for n, a in enumerate(roads) if not a.is_empty]
        jobs = [(n, a, some & ~road if not roads[n].is_empty else some) for n, a, some in jobs]
        jobs += [(n, a.union(over[n]), raised & road) for n, a in far] + [(n, a, road & ~raised) for n, a in far]
        for n, area, some in jobs:
            if area.is_empty:
                continue
            x0, y0, x1, y1 = area.bounds
            near = np.flatnonzero(some & (high[:, 0] > x0) & (low[:, 0] < x1) & (high[:, 1] > y0) & (low[:, 1] < y1))
            sh.prepare(area)
            corners = sh.contains_xy(area, plan[near].reshape(-1, 2)).reshape(-1, 3)
            shape = sh.polygons(np.concatenate([plan[near], plan[near][:, :1]], 1))
            size = sh.area(shape)
            upright = size < 1e-10
            middle = sh.contains_xy(area, plan[near].mean(1))
            # The two halves of a wall go together.
            middle[upright] = sh.contains_xy(area, (low[near][upright] + high[near][upright]) / 2)
            whole = np.where(upright, middle, False)
            flat = ~upright
            whole[flat] = sh.contains_properly(area, shape[flat])
            touched = np.zeros(len(near), bool)
            touched[flat] = ~whole[flat] & sh.intersects(area, shape[flat])
            owner[near[whole]] = n
            # A house belongs to one tile whole; only the wide pieces of the ground are cut.
            small = touched & (size < 4e-7) & (name != "bay")
            owner[near[small & middle]] = n
            for k in np.flatnonzero(touched & ~small):
                cut.setdefault(near[k], []).append((n, area))
        for k, places in cut.items():
            # The parts that tiles replace can overlap where a square of water lies between them.
            if owner[k] < NONE:
                continue
            whole = left = sh.Polygon(plan[k])
            made = []
            for n, area in places:
                made += [(n, p) for p in pieces(whole.intersection(area))]
                left = left.difference(area)
            if not made:
                continue
            owner[k] = CUT
            for n, p in made + [(NONE, p) for p in pieces(left)]:
                extra.append(struct.pack("<IHBx6f", k, n, number, *np.column_stack([p[:, 0], -p[:, 1]]).ravel()))
        # A small thing goes whole to the tile its middle is in, or stays whole.
        thing, first, last = found[number]
        whole = ((last - first)[:, [0, 2]].max(1) < THING) & (np.bincount(thing, owner != NONE) > 0)
        whole &= np.bincount(thing, ~raised & ~road & (tri[..., 1].max(1) > WATER)) == 0
        spot = (first + last) / 2
        holder = np.full(len(whole), NONE, "<u2")
        for n, area in enumerate(areas):
            holder[whole & sh.contains_xy(area, spot[:, 0], -spot[:, 2])] = n
        old = whole & (np.bincount(thing, road) > .5 * np.bincount(thing))
        for n, area in far:
            holder[old & (holder == NONE) & sh.contains_xy(area, spot[:, 0], -spot[:, 2])] = n
        chosen = whole[thing]
        owner[chosen] = holder[thing[chosen]]
        extra = [e for e in extra if e[6] != number or not chosen[struct.unpack_from("<I", e)[0]]]
        order.append([name, len(tri)])
        body += owner.tobytes()
        print(name, len(tri), "triangles,", int((owner < NONE).sum()), "replaced,", int((owner == CUT).sum()), "cut")
    revision = json.loads((model.parent / "tables.json").read_text())["revision"]
    body += b"\0" * (-len(body) % 4)
    (out / "split.bin").write_bytes(body + b"".join(extra))
    manifest = dict(bay=revision, layers=order, tiles=[{k: t[k] for k in ("name", "at", "tall")} for t in tiles])
    if (out / "tiles.json").exists():
        old = json.loads((out / "tiles.json").read_text())
        if [t["name"] for t in old["tiles"]] == [t["name"] for t in manifest["tiles"]]:
            manifest["blocks"] = old["blocks"]
    (out / "tiles.json").write_text(json.dumps(manifest) + "\n")
    print(len(extra), "pieces,", len(tiles), "tiles")


if __name__ == "__main__":
    main(*map(Path, sys.argv[1:4]))
