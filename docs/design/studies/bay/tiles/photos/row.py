"""Decides which house of a row each flattened front shows (README.md). A camera's place can be off by half a house, and homes in a row look alike,
so one front alone can't tell. The whole row can: widths and gaps follow each other like the bars of a barcode, and the camera's error changes slowly."""
import math
import numpy as np

REACH = 14.   # metres that a front may have moved along the street
STEADY = 1.5  # metres by which that changes from one house to the next
WIDTH = 1.    # metres by which a width is misread
LOST = 9.     # what it costs to leave a front out
SURE = 4.     # how much worse every other answer has to be
HEIGHT = .6, 1.75  # a wall's height on the map over the height that was read, at the least and at the most: a story more or less is another house
HIDDEN = .4   # the share of a wall that a tree or a car may have hidden, so that a front was read too narrow


def rows(homes):
    """Homes in the order of the drive, split where the street side, its direction or the row ends. Each is a list of places in `homes`."""
    out = []
    for n, t in enumerate(homes):
        a, b = np.array(t["a"]), np.array(t["b"])
        for row in reversed(out[-4:]):
            p, q = (np.array(homes[row[-1]][k]) for k in "ab")
            d = (q - p) / np.linalg.norm(q - p)
            along, aside = (a + b - p - q) / 2 @ d, (a + b - p - q) / 2 @ np.array([d[1], -d[0]])
            if d @ (b - a) / np.linalg.norm(b - a) > .97 and abs(aside) < 8 and 3 < abs(along) < 40:
                row.append(n)
                break
        else:
            out.append([n])
    return out


def match(reads, walls):
    """The number of each read's wall, or None where `judge` isn't sure enough."""
    return [j if why == "sure" or why == "narrow" else None for j, why, _ in judge(reads, walls)]


def judge(reads, walls):
    """`reads` are (place, width, pitched or None) along a street in the order of the walls, and `walls` are (place, width, pitched), both in metres. Returns for
    each read the number of its wall, why it is or isn't that one, and by how much the next best other wall and no wall at all are worse:
    `sure` when both are much worse; `narrow` when only another wall is, but the front was read narrower than the wall, which something before it explains, and
    the front beside it is sure and off by as much; and otherwise not: `other` wall fits about as well, `weak`, or `none` fits."""
    best, picks = solve(reads, walls)
    out = []
    for i, j in enumerate(picks):
        if j is None:
            out.append((None, "none", (None, None)))
            continue
        other, none = solve(reads, walls, (i, j), i)[0] - best, solve(reads, walls, (i, None))[0] - best
        out.append((j, "other" if other <= SURE else "sure" if none > SURE else "weak", (other, none)))
    shift = lambda i: reads[i][0] - walls[out[i][0]][0]
    for i, (j, why, by) in enumerate(list(out)):
        near = [k for k in (i - 1, i + 1) if 0 <= k < len(out) and out[k][1] == "sure"]
        if why == "weak" and by[1] > 0 and 0 <= walls[j][1] - reads[i][1] < HIDDEN * walls[j][1] and any(abs(shift(i) - shift(k)) < STEADY for k in near):
            out[i] = j, "narrow", by
    return out


def solve(reads, walls, without=None, must=None):
    """The cheapest way to give every read a wall of its own, in order. Returns its cost and the walls.
    `without` is a read and the wall it may not have, or None for leaving it out, and `must` a read that may not be left out."""
    # What the cheapest way costs that ends with read i on wall j, and which it came from.
    done = {(-1, -1): (0., None)}
    for i, (at, wide, pitched) in enumerate(reads):
        fresh = {}
        for (k, j0), (cost, _) in done.items():
            if must is not None and k < must < i:
                continue
            lost = cost + LOST * (i - k - 1)
            for j in range(j0 + 1, len(walls)):
                shift = at - walls[j][0]
                if abs(shift) > REACH or without in ((i, j), (i, None)):
                    continue
                c = lost + ((wide - walls[j][1]) / WIDTH) ** 2 + (shift / REACH) ** 2
                c += 2. * (pitched is False and walls[j][2])
                if k >= 0:
                    c += min(9., ((shift - reads[k][0] + walls[j0][0]) / STEADY / math.sqrt(i - k)) ** 2)
                if (i, j) not in fresh or c < fresh[i, j][0]:
                    fresh[i, j] = c, (k, j0)
        done |= fresh
    if not (ends := {s: v for s, v in done.items() if must is None or s[0] >= must}):
        return math.inf, [None] * len(reads)
    end = min(ends, key=lambda s: done[s][0] + LOST * (len(reads) - s[0] - 1))
    total, picks = done[end][0] + LOST * (len(reads) - end[0] - 1), [None] * len(reads)
    while end[0] >= 0:
        picks[end[0]] = end[1]
        end = done[end][1]
    return total, picks


def stands(form, tall):
    """Whether a wall is about as high as the front that was read. On the map it can reach up to the gable's peak."""
    low = form.get("foot", 0)
    top = form.get("top", low + tall) - low
    peak = max([top, *(g[2] - low for g in form.get("gables") or [])])
    return tall >= HEIGHT[0] * top and tall <= HEIGHT[1] * peak


def settle(homes, forms):
    """Moves each form to the home it really shows, and leaves out those that could be a neighbor's. Returns the forms that stay, and a line about every one."""
    lines = []
    told, out = {t["seed"]: t for t in forms}, []
    for row in rows(homes):
        mine = [homes[n] for n in row]
        a, b = np.array(mine[0]["a"]), np.array(mine[0]["b"])
        d = (b - a) / np.linalg.norm(b - a)
        mine.sort(key=lambda t: np.array(t["a"]) @ d)
        place = lambda t: (float((np.array(t["a"]) + t["b"]) / 2 @ d), math.dist(t["a"], t["b"]))
        walls = [(*place(t), t.get("roof") != "flat") for t in mine]
        reads = []
        for t, (at, wide, _) in zip(mine, walls):
            if r := told.get(t["seed"]):
                x0, x1 = r["ends"]
                reads.append((at + (x0 + x1 - wide) / 2, x1 - x0, None if not r.get("roof") else r["roof"] != "flat", r))
        # Two cells can show the same house: the one that shows it nearer its middle stays.
        for r, (j, why, by) in zip(reads, judge([r[:3] for r in reads], walls)):
            if j is not None and not stands(r[3], mine[j]["tall"]):
                why = "height"
            number = lambda v: None if v is None or v == math.inf else round(v, 1)
            lines.append(dict(sheet=r[3].get("sheet"), n=r[3].get("n"), why=why, read=round(r[1], 1), wall=number(j is not None and walls[j][1] or None), tall=number(None if j is None else mine[j]["tall"]),
                              moved=number(None if j is None else r[0] - walls[j][0]), other=number(by[0]), none=number(by[1]), row=len(reads)))
            if why in ("sure", "narrow"):
                t = mine[j]
                out.append(dict(r[3], seed=t["seed"], a=t["a"], b=t["b"], tall=t["tall"], moved=round(r[0] - walls[j][0], 1)))
    return out, lines
