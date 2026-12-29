"""Evens out the mapped streets: one line from end to end, straight where it is nearly straight, one width all along."""
from collections import defaultdict
import numpy as np, shapely as sh

STRAIGHT = 1.8  # metres a street may be off its mapped line
CORNER = 9      # metres before a bend where it starts to turn


def smooth(line):
    """Rounds the bends, and leaves the ends."""
    p = np.asarray(line.simplify(STRAIGHT).coords)
    if len(p) < 3 or np.allclose(p[0], p[-1]):
        return line if len(p) < 4 else sh.LineString(p)
    out = [p[0]]
    for a, b, c in zip(p, p[1:], p[2:]):
        u, v = a - b, c - b
        m, n = np.linalg.norm(u), np.linalg.norm(v)
        r = min(CORNER, m / 2.2, n / 2.2)
        s, e = b + u / m * r, b + v / n * r
        out += [(1 - t) ** 2 * s + 2 * t * (1 - t) * b + t * t * e for t in (0, .33, .67, 1)]
    return sh.LineString([*out, p[-1]])


def even(roads):
    """`roads`: line, width, kind, whether one way, name."""
    kinds = defaultdict(list)
    out = []
    for r in roads:
        if r[4]:
            kinds[r[2], r[3], r[4]].append(r)
        else:
            out.append((smooth(r[0]), *r[1:4]))
    for (kind, oneway, _), found in kinds.items():
        merged = sh.line_merge(sh.MultiLineString([r[0] for r in found]))
        for line in sh.get_parts(merged):
            near = line.buffer(.5)
            on = [(r[1], r[0].length) for r in found if near.contains(r[0])] or [(r[1], r[0].length) for r in found]
            width = sorted(w for w, n in on for _ in range(max(1, int(n / 10))))
            out.append((smooth(line), width[len(width) // 2], kind, oneway))
    return out
