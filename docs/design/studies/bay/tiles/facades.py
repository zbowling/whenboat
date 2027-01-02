"""What each building's walls are, for the shader that draws its front (docs/domain/content-packs.md).

Reads the near models that web/brand/bay/city.mjs packed, and lots with what they are used for. For every wall it finds
the lot, the street side, the ground at its door and the style, and writes web/brand/bay/tiles/fronts/<tile>.bin. The
models themselves stay as they are. Run it again after a tile's near model changes, then city.mjs again.

    python3 facades.py look  LOTS WORK [tile ...]   measure the buildings of each tile
    python3 facades.py learn LOTS WORK              learn the styles from the surveyed lots
    python3 facades.py write LOTS WORK [tile ...]   write the files

    python3 facades.py keep  OLD [--repainted] tile ...           after a change to a few buildings: take every other wall's facts over

Use --repainted when a rebuild changes wall paint. It carries the wall style over only when all three corners still match.
OLD is a copy of web/brand/bay as it was before the change, with its city, detail and tiles folders. LOTS has the lots that lots.py saved, and WORK is a scratch folder.
"""
import json
import pickle
import struct
import sys
import zlib
from collections import defaultdict
from multiprocessing import Pool
from pathlib import Path

import numpy as np
import shapely as sh
from scipy.sparse import coo_matrix
from scipy.spatial import cKDTree
from scipy.sparse.csgraph import connected_components

BAY = Path(__file__).resolve().parents[5] / "web/brand/bay"
SCALE, TALL = 36000., 1.25
STYLES = ["plain", "italianate", "stick", "queenanne", "edwardian", "stucco", "bungalow", "modern", "", "office", "brick", "civic"]
SHOP = 16
# The sides of a building: against its neighbor, a back or a garden, a street, and the street its door is on.
JOINED, BACK, STREET, DOOR, ROOF, PITCHED = 0, 1, 2, 3, 8, 9
STEP = .05


def linear(color):
    c = np.array([int(color[k:k + 2], 16) for k in (0, 2, 4)]) / 255
    return np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)


WALLS = np.array([linear(g["paint"]) for g in json.load(open(BAY / "look.json"))["glow"] if g["kind"] == 2])
LAWN = linear("a3c78a")
# Pavement, streets, paths, the city ground and lawns: no roof has these paints.
EARTH = np.array([linear(c) for c in ("dddfd9", "b3b9b9", "dbd0b4", "87929a", "ccd3d5", "ebe9e4", "a3c78a")])


def tiles():
    """Every tile's name, and the file and part that have its near model."""
    table = json.load(open(BAY / "tiles/tiles.json"))
    # By their order in a block: two tiles can have one place, a shore each.
    members = {b["name"]: [table["tiles"][i]["name"] for i in b["tiles"]] for b in table["blocks"]}
    for block in json.load(open(BAY / "city/city.json"))["blocks"]:
        for name, t in zip(members[block["file"]], block["tiles"], strict=True):
            if "near" in t:
                yield name, f"city/{block['file']}.bin", t["near"]
            elif "more" in t:
                yield name, f"detail/{block['file']}.{t['more'][0]['file']}.bin", t["more"][0]["part"]


def unpack(file, part):
    """The corners in real metres on the whole map (east, up, south), normals, colors and triangles of a packed model, and its checksum."""
    b = (BAY / file).read_bytes()
    a, z = struct.unpack_from("<II", b, 4 + 4 * part)
    b = zlib.decompress(b[a:z], -15)
    n, m, k = struct.unpack_from("<III", b)
    step, *low = struct.unpack_from("<fiii", b, 12)
    raw = np.frombuffer(b, np.uint8)
    palette = np.frombuffer(b, "<u2", k * 3, 28).reshape(-1, 3) / 65535
    at = 28 + k * 6

    def planes(count, wide):
        nonlocal at
        v = sum(raw[at + count * i:at + count * (i + 1)].astype(np.int64) << (8 * i) for i in range(wide))
        at += count * wide
        return v

    def signed(v):
        return (v >> 1) ^ -(v & 1)

    p = np.stack([(np.cumsum(signed(planes(n, 3))) + low[i]) * step for i in range(3)], 1)
    normals = np.stack([((np.cumsum(signed(planes(n, 1))) + 128) % 256 - 128) / 127 for _ in range(3)], 1)
    colors = palette[planes(n, 2)]
    back = planes(m, 3)
    first = np.cumsum(back == 0) - (back == 0)
    return p * [SCALE, SCALE / TALL, SCALE], normals, colors, (first - back).reshape(-1, 3), zlib.crc32(b)


class Ground:
    """What looks up, to ask how high it is somewhere."""

    def __init__(self, corners):
        self.flat = corners
        self.tree = sh.STRtree(sh.polygons(corners[:, :, [0, 2]]))
        k = np.cross(corners[:, 1] - corners[:, 0], corners[:, 2] - corners[:, 0])
        self.k = np.where(abs(k[:, 1:2]) > 1e-6, k, [0, 1, 0])

    def heights(self, spots):
        """Pairs of a spot and a height there."""
        i, t = self.tree.query(sh.points(spots), predicate="intersects")
        a, k = self.flat[t, 0], self.k[t]
        return i, a[:, 1] - (k[:, 0] * (spots[i, 0] - a[:, 0]) + k[:, 2] * (spots[i, 1] - a[:, 2])) / k[:, 1]

    def highest(self, spots, under):
        """The highest thing at each spot that is lower than `under` there; nan when there is none."""
        i, y = self.heights(spots)
        out = np.full(len(spots), -np.inf)
        ok = y < under[i]
        np.maximum.at(out, i[ok], y[ok])
        return np.where(np.isfinite(out), out, np.nan)


def joined(count, things, ties):
    """Groups of things, counted from 0: those with a tie in common are one group."""
    _, tie = np.unique(ties, return_inverse=True)
    links = coo_matrix((np.ones(len(tie)), (things, count + tie.ravel())), shape=[count + len(tie)] * 2)
    return np.unique(connected_components(links, directed=False)[1][:count], return_inverse=True)[1].ravel()


def walls(c, n, corners, homes=None):
    """Which triangles are walls for the shader: those in a paint of the map's own. A home of seen/homes.json has its windows in the model, on the walls in its own paint and on its front in any."""
    import homefronts
    homes = homefronts.load() if homes is None else homes
    up, paint = abs(n[:, 1]) < .12, abs(c[:, None] - WALLS[None]).max(2).min(1) < .004
    middle = corners.mean(1)[:, [0, 2]] * [1, -1]
    return up & paint & ~sh.contains_xy(homefronts.shown(homes), *middle.T)


def look(p, normals, colors, faces, lots):
    """The walls of a tile and the buildings they belong to."""
    corners = p[faces]
    c, n = colors[faces[:, 0]], normals[faces[:, 0]]
    wall = np.where(walls(c, n, corners))[0]
    lawn = abs(c - LAWN).max(1) < .02
    leaves = (c[:, 1] > c[:, 0] * 1.12) & (c[:, 1] > c[:, 2] * 1.12) & (abs(c[:, None] - WALLS[None]).max(2).min(1) > .004)
    up = np.where((n[:, 1] > .5) & (lawn | ~leaves))[0]
    ground = Ground(corners[up])
    earth = Ground(corners[up[abs(c[up][:, None] - EARTH[None]).max(2).min(1) < .004]])
    if not len(wall):
        return None
    out = n[wall][:, [0, 2]]
    out = out / np.linalg.norm(out, axis=1)[:, None]
    # Triangles that share a corner and face one way are one wall. Two sets of angles, so that no pair falls between them.
    places = np.unique(np.round(corners[wall] / .02).reshape(-1, 3).astype(np.int64), axis=0, return_inverse=True)[1].ravel()
    angle = np.repeat(np.degrees(np.arctan2(out[:, 1], out[:, 0])) % 360 / 6, 3)
    many = len(wall)
    of = joined(many, np.tile(np.repeat(np.arange(many), 3), 2),
                np.concatenate([places * 120 + np.round(angle).astype(int) % 60, places * 120 + 60 + np.floor(angle).astype(int) % 60]))
    # The way a wall faces is that of all of it: a model's own normals are half a degree off.
    k = np.cross(corners[wall, 1] - corners[wall, 0], corners[wall, 2] - corners[wall, 0])[:, [0, 2]]
    k *= np.sign((k * out).sum(1))[:, None]
    size = np.linalg.norm(k, axis=1) / 2

    def faced(of, count):
        whole = np.zeros((count, 2))
        np.add.at(whole, of, k + out * 1e-6)
        whole /= np.linalg.norm(whole, axis=1)[:, None]
        return whole, np.stack([-whole[:, 1], whole[:, 0]], 1)

    facing, along = faced(of, of.max() + 1)

    def measure(of, count):
        w = np.repeat(of, 3)
        q = corners[wall].reshape(-1, 3)
        u = (q[:, [0, 2]] * along[w]).sum(1)
        lo, hi, low, top = np.full(count, np.inf), np.full(count, -np.inf), np.full(count, np.inf), np.full(count, -np.inf)
        np.minimum.at(lo, w, u), np.maximum.at(hi, w, u), np.minimum.at(low, w, q[:, 1]), np.maximum.at(top, w, q[:, 1])
        left, right = np.full(count, -np.inf), np.full(count, -np.inf)
        for end, at_ in ((left, abs(u - lo[w]) < .4), (right, abs(u - hi[w]) < .4)):
            np.maximum.at(end, w[at_], q[at_, 1])
        d = np.zeros(count)
        np.add.at(d, w, (q[:, [0, 2]] * facing[w]).sum(1) / 3)
        d /= np.bincount(of, minlength=count)
        eaves = np.minimum(left, right)
        # More than a gable stands over the lower end: a tower over its base, or a wall with a slanted end.
        eaves = np.where((top - eaves > 5) | ((top - eaves > 2) & (np.bincount(of, size, count) > .7 * (hi - lo) * (top - low))), top, eaves)
        return lo, hi, low, eaves, top, facing * d[:, None] + along * ((lo + hi) / 2)[:, None]

    lo, hi, low, eaves, top, mid = measure(of, len(facing))
    # Parts of one flat wall can meet without a shared corner.
    flat = sh.STRtree(sh.points(mid))
    a, b = flat.query(sh.points(mid), predicate="dwithin", distance=60)
    a, b = a[a < b], b[a < b]
    gap = abs(((mid[a] - mid[b]) * facing[a]).sum(1))
    shift = ((mid[b] - mid[a]) * along[a]).sum(1)
    meet = ((facing[a] * facing[b]).sum(1) > .999) & (gap < .15) & (abs(shift) < (hi - lo)[a] / 2 + (hi - lo)[b] / 2 - .3)
    meet &= (np.maximum(low[a], low[b]) < np.minimum(top[a], top[b]) + .1)
    of = joined(len(facing), np.concatenate([a[meet], b[meet]]), np.tile(np.arange(meet.sum()), 2))[of]
    facing, along = faced(of, of.max() + 1)
    lo, hi, low, eaves, top, mid = measure(of, len(facing))
    # A gable stands on the wall below it.
    gable = eaves - low < .6
    under = defaultdict(list)
    for i in np.where(~gable)[0]:
        under[tuple(np.round(mid[i] / 12).astype(int))].append(i)
    join = np.arange(len(facing))
    for g in np.where(gable)[0]:
        x, z = np.round(mid[g] / 12).astype(int)
        best = [i for a in (-1, 0, 1) for b in (-1, 0, 1) for i in under.get((x + a, z + b), ())
                if facing[i] @ facing[g] > .99 and abs((mid[i] - mid[g]) @ facing[g]) < .5 and abs(eaves[i] - low[g]) < 1.2
                and min(hi[i], hi[g]) - max(lo[i], lo[g]) > .5 * (hi[g] - lo[g])]
        if best:
            join[g] = min(best, key=lambda i: abs(lo[i] - lo[g]) + abs(hi[i] - hi[g]))
    keep, of = np.unique(join[of], return_inverse=True)
    facing, along = faced(of, len(keep))
    lo, hi, low, eaves, top, mid = measure(of, len(keep))
    wide, foot = hi - lo, low + 1.5
    tall = eaves - foot
    count = len(keep)

    def lot(spots):
        found = np.full(len(spots), -1)
        i, t = lots["tree"].query(sh.points(spots), predicate="within")
        found[i] = t
        return found

    home = lot(mid - facing * 1.2)
    # Outward from the wall: where its lot ends, and what is there.
    side = np.full(count, BACK)
    ends, beyond = np.full(count, np.inf), np.full(count, -1)
    open_ = home >= 0
    for s in np.arange(.5, 16, .75):
        i = np.where(open_)[0]
        if not len(i):
            break
        there = lot(mid[i] + facing[i] * s)
        left = there != home[i]
        ends[i[left]], beyond[i[left]] = s, there[left]
        open_[i[left]] = False
    side[np.isfinite(ends) & (beyond < 0)] = STREET
    # A neighbor's building that hides more than half of the wall.
    tight = np.where((ends < 1.8) & (beyond >= 0))[0]
    if len(tight):
        hidden = np.zeros(len(tight), int)
        for s in (-.3, 0, .3):
            i, y = ground.heights(mid[tight] + facing[tight] * 1.3 + along[tight] * (s * wide[tight])[:, None])
            hidden[np.unique(i[y > (foot + .55 * tall)[tight][i]])] += 1
        side[tight[hidden > 1]] = JOINED
    # The ground in front, which on a slope is well up the wall, or what else is there but the porch's roof. A floor that
    # stands back has none at its foot.
    street = np.where(side != JOINED)[0]
    over = np.zeros(count, bool)
    if len(street):
        at_ = [mid[street] + facing[street] * 1.6 + along[street] * (s * wide[street])[:, None] for s in (-.3, 0, .3)]
        level = np.stack([earth.highest(q, foot[street] + np.minimum(6, .6 * (top - foot)[street])) for q in at_], 1)
        other = np.stack([ground.highest(q, foot[street] + 1.3) for q in at_], 1)
        level = np.where(np.isfinite(level).any(1)[:, None], level, other)
        some = np.isfinite(level).any(1)
        level = np.where(some, np.nanmedian(np.where(some[:, None], level, 0), 1), foot[street])
        over[street] = (level < foot[street] - 2) & (side[street] == STREET)
        foot[street] = np.where(over[street], foot[street], level)
    tall = eaves - foot
    # The door is on the narrower of a lot's street sides.
    turn = np.round(np.degrees(np.arctan2(facing[:, 0], facing[:, 1])) / 45).astype(int) % 8
    doors = defaultdict(lambda: defaultdict(float))
    for i in np.where((side == STREET) & (wide > 2.5) & ~over)[0]:
        doors[home[i]][turn[i]] += wide[i]
    for i in np.where((side == STREET) & (wide > 2.5) & ~over)[0]:
        ways = doors[home[i]]
        if turn[i] == min(ways, key=lambda d: ways[d] if ways[d] > 3.5 else 99):
            side[i] = DOOR
    # Roofs: what looks up from more than a floor over a building's foot.
    bases = defaultdict(list)
    for i, h in enumerate(home):
        if h >= 0:
            bases[h].append(i)
    spots = corners[up].mean(1)
    under_ = lot(spots[:, [0, 2]])
    rooms = {h: (min(foot[i]), max(eaves[i] - foot[i]), bool((top[i] - eaves[i] > .8).any()), wide[i][side[i] == DOOR].sum())
             for h, i in bases.items()}
    base = np.array([rooms[h][0] if h in rooms else np.inf for h in under_])
    roofs = (spots[:, 1] > base + 2.2) & ~lawn[up]
    return dict(faces=len(faces), wall=wall, of=of, foot=foot, tall=tall, wide=wide, side=side, home=home,
                roof=up[roofs], roof_home=under_[roofs], pitched=n[up[roofs], 1] < .97,
                rooms={int(lots["number"][h]): r for h, r in rooms.items()})


def features(lot, room):
    """What a style is guessed from."""
    _, tall, pitched, front = room
    return [lot["year"], lot["year"] == 1900, lot["floors"], lot["units"], lot["space"], *lot["size"], lot["ground"], tall, pitched, front,
            *(lot["use"] == u for u in ("house", "flats", "homes", "shop"))]


def style_of(lot, room, number, learned):
    """The style, whether there is a shop below, and the floors."""
    tall, pitched, use, year = room[1], room[2], lot["use"], lot["year"]
    known = lot.get("style")
    chance = (number * 7919 % 97) / 97
    if known:
        style = known
    elif use == "brick" and tall < 24 or use == "civic" and tall < 16:
        style = use
    elif use in ("office", "civic", "brick"):
        style = "office" if tall > 18 else "brick" if chance < .4 else "modern"
    elif tall > 32:
        style = "office" if chance < .4 else "modern"
    elif year > 1955:
        style = "modern"
    elif lot["county"] == "sf" and use != "other":
        style = str(learned.predict([features(lot, room)])[0])
    elif use == "homes" or tall > 11:
        style = "modern" if year > 1930 or not year else "edwardian"
    elif year and year < 1905:
        style = "queenanne" if pitched and chance < .6 else "stick" if pitched else "italianate"
    elif pitched:
        style = "bungalow" if year or tall < 6.4 else "queenanne" if chance < .6 else "stick"
    else:
        style = "stucco" if tall < 8 else "edwardian"
    floors = lot["floors"]
    if not (1 <= floors <= 60 and 2.5 < (tall - .3) / floors < 5):
        floors = max(1, round((tall - .5) / 3.3))
    return STYLES.index(style) + SHOP * (use == "shop"), min(int(floors), 255)


def steps(v, bits):
    d = np.diff(v, prepend=0).astype(np.int64)
    d = (d + (1 << (bits - 1))) % (1 << bits) - (1 << (bits - 1))
    return ((d << 1) ^ (d >> 63)) & ((1 << bits) - 1)


def planes(v, wide):
    return b"".join(((v >> (8 * i)) & 255).astype(np.uint8).tobytes() for i in range(wide))


def written(found, crc, lots, learned, name=None):
    """The file: each triangle's wall, counted from 1, then every wall's foot, height, style, floors, side and number."""
    number = np.zeros(found["faces"], np.int64)
    walls = []
    kinds, seeds = {}, {}

    def kind(h, tall=0):
        if h < 0:
            return 0, max(1, min(255, round(tall / 3.3))), 1
        n = int(lots["number"][h])
        if h not in kinds:
            kinds[h] = (*style_of(lots["lots"][h], found["rooms"][n], n, learned), n * 7919 % 251 + 1)
        return kinds[h]

    order = np.full(len(found["foot"]), -1)
    for t, w in zip(found["wall"], found["of"]):
        if found["wide"][w] < .6 or found["tall"][w] < .8:
            continue
        if order[w] < 0:
            walls.append((round(found["foot"][w] / STEP), round(found["tall"][w] / STEP), *kind(found["home"][w], found["tall"][w])[:2],
                         found["side"][w], kind(found["home"][w], found["tall"][w])[2]))
            order[w] = len(walls)
        number[t] = order[w]
    tops = {}
    for t, h, slope in zip(found["roof"], found["roof_home"], found["pitched"]):
        if (h, slope) not in tops:
            style, _, seed = kind(h)
            walls.append((0, 0, style, 0, PITCHED if slope else ROOF, seed))
            tops[h, slope] = len(walls)
        number[t] = tops[h, slope]
    if len(walls) > 65535:
        raise ValueError(f"{len(walls)} walls")
    return packed(number, np.array(walls, np.int64).reshape(-1, 6), crc, name)


def rows(path):
    """What `written` wrote: each triangle's wall, the walls, and the checksum of the model."""
    b = zlib.decompress(path.read_bytes(), -15)
    faces, many, crc = struct.unpack_from("<III", b)
    raw, at = np.frombuffer(b, np.uint8), 12

    def planes_(count, wide):
        nonlocal at
        v = sum(raw[at + count * i:at + count * (i + 1)].astype(np.int64) << (8 * i) for i in range(wide))
        at += count * wide
        return v
    back = lambda v: np.cumsum((v >> 1) ^ -(v & 1)) % 65536
    number, foot = back(planes_(faces, 2)), back(planes_(many, 2))
    foot = np.where(foot > 32767, foot - 65536, foot)
    return number, np.stack([foot, planes_(many, 2), *(planes_(many, 1) for _ in range(4))], 1), crc


def packed(number, r, crc, name=None):
    # A style with zero floors is plain paint in clients without the atlas.
    signs = json.loads((BAY / "signs.json").read_text()).get(name, [])
    if signs:
        records = []
        for sign in signs:
            y = [round(c[2] * TALL / .1) * .1 / TALL for c in sign["corners"]]
            records.append([round(y[0] / STEP), round((y[2] - y[0]) / STEP), 255, 0, sign["ink"], sign["slot"]])
        number[-2 * len(records):] = np.repeat(np.arange(len(records)) + len(r) + 1, 2)
        r = np.vstack((r, records))
    if len(r) > 65535:
        raise ValueError("Too many walls")
    body = struct.pack("<III", len(number), len(r), crc) + planes(steps(number, 16), 2) + planes(steps(r[:, 0], 16), 2)
    body += planes(np.clip(r[:, 1], 0, 65535), 2) + b"".join(planes(r[:, k], 1) for k in (2, 3, 4, 5))
    squeeze = zlib.compressobj(9, zlib.DEFLATED, -15)
    return squeeze.compress(body) + squeeze.flush()


def keep(old, names, repainted=False):
    """A triangle that is where it was, in the color that it had, keeps its wall. Repainted homes, as in seen/homes.json, get none from the shader where close.py made finer models: those have windows on every wall, and two sets would overlap. Elsewhere only their fronts do, so their other walls keep what they had."""
    import homefronts
    seen = homefronts.shown()
    paints = np.array([linear(t["wall"]) for t in homefronts.load()])
    global BAY
    new = BAY
    BAY = Path(old)
    was = {t[0]: unpack(*t[1:]) for t in tiles() if t[0] in names}
    BAY = new
    for name, file, part in [t for t in tiles() if t[0] in names]:
        number, r, crc = rows(Path(old) / "tiles/fronts" / f"{name}.bin")
        p, _, colors, faces, mark = was[name]
        if crc != mark or len(number) != len(faces):
            sys.exit(f"{name}: OLD has no fronts for its own model")
        # By nearness: a square whose bounds changed has all of its corners rounded anew, by up to a few centimetres.
        about = lambda p, faces: np.concatenate([p[faces].mean(1), np.sort(np.linalg.norm(p[faces] - p[faces][:, [1, 2, 0]], axis=2), 1)], 1)
        if repainted:
            previous = p[faces]
        tree, had = cKDTree(about(p, faces)), colors[faces[:, 0]]
        p, _, colors, faces, mark = unpack(file, part)
        far, of = tree.query(about(p, faces), distance_upper_bound=.15)
        kept = np.where(np.isfinite(far), np.append(number, 0)[of], 0)
        here = colors[faces[:, 0]]
        same = abs(np.append(had, had[:1], 0)[of] - here).max(1) < .01
        if not any((BAY / "tiles").glob(f"{name}.close*.glb")):
            same |= (abs(here[:, None] - paints[None]).max(2) < .01).any(1)
        if repainted:
            # A shared centroid and edge lengths alone can also match a reflected triangle.
            rows_ = np.flatnonzero((kept > 0) & ~same)
            before = previous[of[rows_]]
            after = p[faces[rows_]]
            equal = (before[:, :, None] == after[:, None, :]).all(axis=3)
            same[rows_] = equal.any(axis=2).all(axis=1)
        kept[~same] = 0
        middle = p[faces].mean(1)
        kept[sh.contains_xy(seen, middle[:, 0], -middle[:, 2])] = 0
        # The sign faces are assigned again from the drawing below.
        kept[np.insert(r[:, 2] == 255, 0, False)[kept]] = 0
        used = np.unique(kept[kept > 0])
        body = packed(np.where(kept > 0, np.searchsorted(used, kept) + 1, 0), r[used - 1], mark, name)
        (BAY / "tiles/fronts" / f"{name}.bin").write_bytes(body)
        print(name, len(used), "of", len(r), "walls kept,", len(body), "bytes")


def near(lots, p):
    """The lots around a tile."""
    x, z = p[:, 0], p[:, 2]
    i = np.sort(lots["all"].query(sh.box(x.min() - 40, z.min() - 40, x.max() + 40, z.max() + 40)))
    return dict(number=i, lots=[lots["lots"][k] for k in i], tree=sh.STRtree(lots["shapes"][i]))


def load(folder):
    global LOTS, WORK, LEARNED
    kept = pickle.load(open(Path(folder[0]) / "lots.pkl", "rb"))
    LOTS = dict(kept, all=sh.STRtree(kept["shapes"]))
    WORK = Path(folder[1])
    LEARNED = pickle.load(open(WORK / "styles.pkl", "rb")) if (WORK / "styles.pkl").exists() else None


def one(job):
    mode, name, file, part = job
    kept = WORK / f"{name}.pkl"
    if mode == "look":
        p, normals, colors, faces, crc = unpack(file, part)
        lots = near(LOTS, p)
        kept.write_bytes(pickle.dumps((look(p, normals, colors, faces, lots), crc, dict(number=lots["number"]))))
        return name, 0
    found, crc, lots = pickle.loads(kept.read_bytes())
    out = BAY / "tiles/fronts" / f"{name}.bin"
    if found is None:
        out.unlink(missing_ok=True)
        return name, 0
    lots["lots"] = [LOTS["lots"][k] for k in lots["number"]]
    body = written(found, crc, lots, LEARNED, name)
    out.write_bytes(body)
    return name, len(body)


def learn():
    """A forest over the lots whose style a survey names, tried on blocks it hasn't seen."""
    from sklearn.ensemble import RandomForestClassifier
    from sklearn.model_selection import GroupKFold, cross_val_predict
    x, y, block = [], [], []
    seen = set()
    for kept in WORK.glob("sf*.pkl"):
        found = pickle.loads(kept.read_bytes())[0]
        for n, room in (found or {}).get("rooms", {}).items():
            lot = LOTS["lots"][n]
            if lot.get("style") and n not in seen:
                seen.add(n), x.append(features(lot, room)), y.append(lot["style"]), block.append(lot["id"][:4])
    x, y = np.array(x, float), np.array(y)
    forest = RandomForestClassifier(400, min_samples_leaf=4, random_state=0, n_jobs=4)
    guess = cross_val_predict(forest, x, y, groups=block, cv=GroupKFold(8))
    old = ("italianate", "stick", "queenanne")
    family = [np.array(["victorian" if s in old else s for s in v]) for v in (guess, y)]
    print(f"{len(y)} lots: the style is right for {(guess == y).mean():.1%}, and its family for {(family[0] == family[1]).mean():.1%}")
    forest.fit(x, y)
    forest.n_jobs = 1
    pickle.dump(forest, open(WORK / "styles.pkl", "wb"))


if __name__ == "__main__":
    mode, lots, work, *names = sys.argv[1:]
    if mode == "keep":
        repainted = work == "--repainted"
        keep(lots, names if repainted else [work, *names], repainted)
        sys.exit()
    if mode == "learn":
        load((lots, work))
        learn()
        sys.exit()
    Path(work).mkdir(exist_ok=True, parents=True)
    (BAY / "tiles/fronts").mkdir(exist_ok=True)
    jobs = [(mode, *t) for t in tiles() if not names or t[0] in names]
    total = 0
    with Pool(4, load, [(lots, work)]) as pool:
        for name, size in pool.imap_unordered(one, jobs):
            total += size
    print(len(jobs), "tiles", total, "bytes")
