"""Bake the shade under eaves, inside porches and around shop windows into the near model's vertex colors."""
import json
from pathlib import Path
import numpy as np
import frame as f
from shapes import paint


# The apps recognize lit windows, lamps and streets by their paint.
LOOK = Path(__file__).resolve().parents[5] / "web/brand/bay/look.json"
LIT = {paint(entry["paint"]) for entry in json.loads(LOOK.read_text())["glow"]}
GLASS, SKY = paint("19394e"), paint("19455e")


def hidden(points, size):
    """Depth from one patch of sky. Sample triangle interiors at the same grid points as the corners."""
    faces = points.reshape(-1, 3, 3)
    a, b, c = faces.transpose(1, 0, 2)
    u, v = b - a, c - a
    det = u[:, 0] * v[:, 1] - u[:, 1] * v[:, 0]
    lo = np.ceil(faces[:, :, :2].min(1)).astype(int)
    width, height = np.maximum(0, np.floor(faces[:, :, :2].max(1)).astype(int) - lo + 1).T
    count = np.where(abs(det) > .01, width * height, 0)
    depth = np.full(size * size, -np.inf)
    # A large wall can cover most of the grid. Bound the temporary arrays for long buildings.
    end = count.cumsum()
    for start in range(0, int(end[-1]), 200000):
        at = np.arange(start, min(start + 200000, end[-1]))
        i = np.searchsorted(end, at, side="right")
        offset = at - (end[i] - count[i])
        x, y = lo[i, 0] + offset % width[i], lo[i, 1] + offset // width[i]
        dx, dy = x - a[i, 0], y - a[i, 1]
        s = (dx * v[i, 1] - dy * v[i, 0]) / det[i]
        t = (dy * u[i, 0] - dx * u[i, 1]) / det[i]
        inside = (s >= 0) & (t >= 0) & (s + t <= 1)
        z = a[i, 2] + s * u[i, 2] + t * v[i, 2]
        np.maximum.at(depth, (x + size * y)[inside], z[inside])
    x, y = np.rint(points[:, :2]).astype(int).T
    return depth[x + size * y] > points[:, 2] + 1.25


def even_faces(points, blocked):
    """Share one area-weighted sky sample across the plane of a broad wall or roof.

    A parapet over one corner would otherwise darken an entire diagonal wedge.
    Small surfaces such as the undersides of awnings keep their own gradients.
    """
    a, b, c = points.reshape(-1, 3, 3).transpose(1, 0, 2)
    normal = np.cross(b - a, c - a)
    area = np.linalg.norm(normal, axis=1) / 2
    if not np.any(area >= 3):
        return
    normal /= np.maximum(2 * area[:, None], 1e-10)
    distance = np.sum(normal * a, axis=1)
    plane = np.column_stack((normal, distance)).round(4)
    # Winding does not change the plane.
    plane[normal[np.arange(len(a)), np.abs(normal).argmax(1)] < 0] *= -1
    _, group = np.unique(plane, axis=0, return_inverse=True)
    group = group.ravel()
    values = blocked.reshape(-1, 3)
    total = np.bincount(group, weights=area)
    shade = np.bincount(group, weights=area * values.mean(1)) / np.maximum(total, 1e-10)
    broad = np.isin(group, group[area >= 3])
    values[broad] = shade[group[broad], None]


def shade(mesh, first):
    """One front or landmark, in real metres. Quantize the light to keep the packed palette small."""
    if first == len(mesh.p):
        return
    p = np.concatenate(mesh.p[first:])
    p -= (p.max(0) + p.min(0)) / 2
    p[:, 2] *= f.SCALE / f.TALL
    size = 144
    grid = p * (size / 2 - 2) / max(1, np.linalg.norm(p, axis=1).max())
    blocked = np.zeros(len(p))
    for k in range(16):
        angle, up = k * 2.399963, (k + .5) / 16
        a, b, r = np.cos(angle), np.sin(angle), np.sqrt(1 - up * up)
        view = grid @ np.array([[b, -up * a, r * a], [-a, -up * b, r * b], [0, r, up]])
        blocked += hidden(view + size / 2, size)
    even_faces(p, blocked)
    light = 1 - .095 * np.rint(blocked / 2).clip(0, 7)
    start = 0
    for i in range(first, len(mesh.p)):
        z = mesh.p[i][:, 2]
        end = start + len(z)
        color = tuple(mesh.c[i][0])
        if color in (GLASS, SKY) and np.ptp(z) > 0:
            # Both ends of the reflection keep the same night-light classification.
            mesh.c[i] = np.where(z[:, None] > (z.min() + z.max()) / 2, SKY, GLASS)
        elif color not in LIT:
            mesh.c[i] = mesh.c[i] * light[start:end, None]
        start = end
