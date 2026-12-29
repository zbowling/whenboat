"""The stacks of containers in a port, from the laser scan."""
import math
import numpy as np, shapely as sh
from affine import Affine
from rasterio.features import rasterize
from scipy import ndimage as nd
import frame as f

BOX, LONG, BLOCK = 2.6, 12.4, 7.4  # metres: a container's height and length, and three of them side by side
PAINT = "a4553f", "b8763c", "3f6485", "54789a", "8d9596", "c4c2b8", "5f7f6a", "7c4a44"


def stacks(grid, zone, built):
    """Each block of a stack: its outline, its height and its color."""
    if zone.is_empty:
        return
    tall = grid.data["high"] - grid.data["ground"]
    place = Affine(f.CELL, 0, grid.x, 0, f.CELL, grid.y)
    inside = rasterize([zone], tall.shape, transform=place).astype(bool) & ~built
    names, count = nd.label(nd.binary_opening(inside & (tall > 2) & (tall < 17), np.ones((5, 5))))
    for n, where in enumerate(nd.find_objects(names), 1):
        row, col = np.nonzero(names[where] == n)
        if len(row) * f.CELL**2 < 28:
            continue
        x = grid.x + (col + where[1].start + .5) * f.CELL
        y = grid.y + (row + where[0].start + .5) * f.CELL
        around = sh.MultiPoint(np.column_stack([x, y])).minimum_rotated_rectangle
        if around.geom_type != "Polygon":
            continue
        p = np.asarray(around.exterior.coords)[:3]
        a, b = p[1] - p[0], p[2] - p[1]
        along = a if np.hypot(*a) > np.hypot(*b) else b
        turn = math.atan2(along[1], along[0])
        c, s = math.cos(turn), math.sin(turn)
        u, v = x * c + y * s, y * c - x * s
        i, j = ((u - u.min()) / LONG).astype(int), ((v - v.min()) / BLOCK).astype(int)
        for k in np.unique(i * 10000 + j):
            some = i * 10000 + j == k
            if some.sum() * f.CELL**2 < 12:
                continue
            west, east, south, north = u[some].min(), u[some].max(), v[some].min(), v[some].max()
            high = max(1, round(float(np.median(tall[row[some] + where[0].start, col[some] + where[1].start])) / BOX)) * BOX
            corners = [(q * c - r * s, q * s + r * c) for q, r in ((west, south), (east, south), (east, north), (west, north))]
            middle = np.mean(corners, 0)
            red, green, blue = grid.color(x[some], y[some]).mean(0)
            if 2 * green - red - blue > .06 and red + green + blue < 1.2:
                continue  # trees beside the tracks
            yield sh.Polygon(corners), high, PAINT[int(abs(middle[0] * 7 + middle[1] * 13)) % len(PAINT)]
