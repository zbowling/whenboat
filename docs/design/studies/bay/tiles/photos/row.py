"""Decides which house of a row each flattened front shows (README.md). A camera's place can be off by half a house, and homes in a row look alike,
so one front alone can't tell. The whole row can: widths and gaps follow each other like the bars of a barcode, and the camera's error changes slowly."""
import math
import numpy as np

REACH = 14.   # metres that a front may have moved along the street
STEADY = 1.5  # metres by which that changes from one house to the next
WIDTH = 1.    # metres by which a width is misread
LOST = 9.     # what it costs to leave a front out
SURE = 4.     # how much worse every other house has to be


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
    """`reads` are (place, width, pitched or None) along a street in the order of the walls, and `walls` are (place, width, pitched), both in metres. Returns for
    each read the number of its wall, or None where that isn't sure."""
    best, picks = solve(reads, walls)
    out = []
    for i, j in enumerate(picks):
        # Sure is what stays much better than any other answer for this front.
        out.append(j if j is not None and solve(reads, walls, (i, j))[0] - best > SURE else None)
    return out


def solve(reads, walls, without=None):
    """The cheapest way to give every read a wall of its own, in order. Returns its cost and the walls."""
    # What the cheapest way costs that ends with read i on wall j, and which it came from.
    done = {(-1, -1): (0., None)}
    for i, (at, wide, pitched) in enumerate(reads):
        fresh = {}
        for (k, j0), (cost, _) in done.items():
            lost = cost + LOST * (i - k - 1)
            for j in range(j0 + 1, len(walls)):
                shift = at - walls[j][0]
                if abs(shift) > REACH or (i, j) == without:
                    continue
                c = lost + ((wide - walls[j][1]) / WIDTH) ** 2 + (shift / REACH) ** 2
                c += 2. * (pitched is False and walls[j][2])
                if k >= 0:
                    c += min(9., ((shift - reads[k][0] + walls[j0][0]) / STEADY / math.sqrt(i - k)) ** 2)
                if (i, j) not in fresh or c < fresh[i, j][0]:
                    fresh[i, j] = c, (k, j0)
        done |= fresh
    end = min(done, key=lambda s: done[s][0] + LOST * (len(reads) - s[0] - 1))
    total, picks = done[end][0] + LOST * (len(reads) - end[0] - 1), [None] * len(reads)
    while end[0] >= 0:
        picks[end[0]] = end[1]
        end = done[end][1]
    return total, picks


def settle(homes, forms):
    """Moves each form to the home it really shows, and leaves out those that could be a neighbor's."""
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
        for r, j in zip(reads, match([r[:3] for r in reads], walls)):
            if j is not None:
                t = mine[j]
                out.append(dict(r[3], seed=t["seed"], a=t["a"], b=t["b"], tall=t["tall"], moved=round(r[0] - walls[j][0], 1)))
    return out
