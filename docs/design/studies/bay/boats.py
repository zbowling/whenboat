"""Blender batch export of the boats, one model a class.

    blender -b --factory-startup --python-exit-code 1 -P boats.py -- web/brand/bay

Every number is in metres: y runs forward from the stern, z up from the
waterline and x out from the centreline. The export scales a boat to one unit
long, bow to +Y. Length and beam are the operator's; the rest is estimated
from photographs, so it is right to about a quarter of a metre.
"""
import json
import math
import sys
from pathlib import Path

import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.geometry import delaunay_2d_cdt

WHITE, DECK, METAL, STACK = "f5fbfc", "b4c1c9", "a1bbcb", "8b99a3"
GLASS, MULLION, RUBBER, BOOT, INSIDE = "19394e", "3d6480", "2a3a48", "152638", "4a5b68"
BLUE, AZURE, GREEN = "133dba", "0f8fdc", "5fbe35"
GOLD, ROOF = "fbae17", "ffcb4d"
THICK = .16


def between(knots, y):
    """The value at y on a line through sorted (y, value) knots."""
    if y <= knots[0][0]:
        return knots[0][1]
    for (a, u), (b, v) in zip(knots, knots[1:]):
        if y <= b:
            return u + (v - u) * (y - a) / (b - a)
    return knots[-1][1]


class Boat:
    def __init__(self, length):
        self.length = length
        self.parts = []  # Each part is one attached piece: a list of (points, color).
        self.lamps = {}

    def part(self, faces):
        if not faces:
            raise ValueError("An empty part")
        self.parts.append([([Vector(p) for p in points], color) for points, color in faces])

    def lamp(self, kind, x, y, z):
        """A light that comes on after dark, in the exported model's axes: bow to -z, and one unit long."""
        k = 1 / self.length
        self.lamps.setdefault(kind, []).extend(round(v, 4) for v in (x * k, z * k, .5 - y * k))

    def loft(self, a, b, color, caps=True):
        faces = [([a[i - 1], a[i], b[i], b[i - 1]], color) for i in range(len(a))]
        self.part(faces + ([(a[::-1], color), (b, color)] if caps else []))

    def box(self, x, y, z, color):
        """A box from three (low, high) pairs."""
        ring = [(x[0], y[0]), (x[1], y[0]), (x[1], y[1]), (x[0], y[1])]
        self.loft([(u, v, z[0]) for u, v in ring], [(u, v, z[1]) for u, v in ring], color)

    def tube(self, a, b, radius, color, sides=4, caps=False, end=None):
        a, b = Vector(a), Vector(b)
        axis = (b - a).normalized()
        u = axis.cross(Vector((0, 0, 1)) if abs(axis.z) < .9 else Vector((0, 1, 0))).normalized()
        v = axis.cross(u)
        turns = [(i + .5) * math.tau / sides for i in range(sides)]
        ring = [u * math.cos(t) + v * math.sin(t) for t in turns]
        self.loft([a + p * radius for p in ring], [b + p * (end or radius) for p in ring], color, caps)

    def rail(self, path, height=1.0, bars=2, color=METAL, gap=1.9):
        """A rail along points on a deck or wall. The posts stand on the path and carry the bars."""
        path = [Vector(p) for p in path]
        up = Vector((0, 0, height))
        for a, b in zip(path, path[1:]):
            n = max(1, round((b - a).length / gap))
            for i in range(n + (b == path[-1])):
                foot = a.lerp(b, i / n)
                self.tube(foot - Vector((0, 0, .06)), foot + up, .045, color)
            for bar in range(1, bars + 1):
                self.tube(a + up * bar / bars, b + up * bar / bars, .045, color)

    def skin(self, s, x, region, paints=(), holes=(), stations=(), color=WHITE, only=None):
        """One side of the boat, drawn in (y, z) and bent to x(y, z).

        Paints are (polygon, color), later ones on top. They split the side
        into flat pieces instead of lying over it, so nothing is hidden and
        no two faces share a plane.
        """
        shapes = [region, *holes, *([only] if only else []), *[p for p, _ in paints]]
        points, faces, edges = [], [], []
        for shape in shapes:
            # The triangulation wants every outline counterclockwise.
            area = sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(shape, [*shape[1:], shape[0]]))
            faces.append(list(range(len(points), len(points) + len(shape))))
            points += [Vector(p) for p in (shape if area > 0 else shape[::-1])]
        low, high = min(p[1] for p in region) - 1, max(p[1] for p in region) + 1
        for y in stations:
            edges.append((len(points), len(points) + 1))
            points += [Vector((y, low)), Vector((y, high))]
        flat, _, tris, _, _, origin = delaunay_2d_cdt(points, edges, faces, 1, 1e-4)
        first = 1 + len(holes) + (1 if only else 0)
        out = []
        for tri, of in zip(tris, origin):
            if 0 not in of or any(1 + i in of for i in range(len(holes))) or (only and first - 1 not in of):
                continue
            top = max(of)
            ring = [(s * x(*flat[i]), flat[i][0], flat[i][1]) for i in tri]
            out.append((ring if s > 0 else ring[::-1], paints[top - first][1] if top >= first else color))
        self.part(out)

    def check(self):
        """Every part touches the rest of the boat, so nothing floats."""
        trees = []
        for part in self.parts:
            points = [p for ring, _ in part for p in ring]
            faces, at = [], 0
            for ring, _ in part:
                faces.append(list(range(at, at + len(ring))))
                at += len(ring)
            trees.append((BVHTree.FromPolygons(points, faces, epsilon=.03), points, faces))

        def touch(a, b):
            if trees[a][0].overlap(trees[b][0]):
                return True
            return any(trees[j][0].find_nearest(p, .08)[0] is not None for i, j in ((a, b), (b, a)) for p in trees[i][1])

        reached, edge = {0}, [0]
        while edge:
            a = edge.pop()
            for b in range(len(trees)):
                if b not in reached and touch(a, b):
                    reached.add(b)
                    edge.append(b)
        loose = [i for i in range(len(trees)) if i not in reached]
        if loose:
            raise SystemExit("Loose parts: " + ", ".join(f"{i} at {tuple(round(v, 1) for v in trees[i][1][0])}" for i in loose))

    def export(self, name, output):
        self.check()
        points, faces, colors = [], [], []
        shared = {}
        for part in self.parts:
            for ring, color in part:
                face = []
                for p in ring:
                    q = (round(p.x / self.length, 6), round(p.y / self.length - .5, 6), round(p.z / self.length, 6))
                    if q not in shared:
                        shared[q] = len(points)
                        points.append(q)
                    if shared[q] not in face:
                        face.append(shared[q])
                if len(face) > 2:
                    faces.append(face)
                    colors.append(color)
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(points, [], faces)
        paint = mesh.color_attributes.new(name="Color", type="BYTE_COLOR", domain="CORNER")
        for face, color in zip(mesh.polygons, colors):
            for i in face.loop_indices:
                paint.data[i].color_srgb = [b / 255 for b in bytes.fromhex(color)] + [1]
        material = bpy.data.materials.new(name)
        material.use_nodes = True
        nodes = material.node_tree.nodes
        attribute = nodes.new("ShaderNodeVertexColor")
        attribute.layer_name = "Color"
        material.node_tree.links.new(attribute.outputs["Color"], nodes.get("Principled BSDF").inputs["Base Color"])
        mesh.materials.append(material)
        obj = bpy.data.objects.new(name, mesh)
        bpy.context.collection.objects.link(obj)
        bpy.context.view_layer.objects.active = obj
        obj.select_set(True)
        bpy.ops.export_scene.gltf(filepath=str(output / (name + ".glb")), export_format="GLB",
                                  use_selection=True, export_vertex_color="MATERIAL")
        obj.select_set(False)
        mesh.calc_loop_triangles()
        print(name, len(mesh.loop_triangles), "triangles")


def panes(y0, y1, z0, z1, n, color=MULLION, width=.12):
    """Thin uprights that divide a band of glass."""
    return [([(y - width / 2, z0), (y + width / 2, z0), (y + width / 2, z1), (y - width / 2, z1)], color)
            for y in (y0 + (y1 - y0) * i / n for i in range(1, n))]


def windows(y0, y1, z0, z1, n, gap=.35):
    """Separate windows with the wall between them."""
    step = (y1 - y0) / n
    return [([(y0 + step * i, z0), (y0 + step * (i + 1) - gap, z0), (y0 + step * (i + 1) - gap, z1), (y0 + step * i, z1)], GLASS)
            for i in range(n)]


def bands(curves, length, colors=(GREEN, AZURE, BLUE)):
    """The livery: each curve runs up from the aft end of a color, which fills everything forward of it."""
    return [([*curve, (length + 3, curve[-1][1]), (length + 3, -1), (curve[0][0], -1)], color) for curve, color in zip(curves, colors)]


class Catamaran(Boat):
    """The hulls, decks and sides the Bay's catamarans share.

    plan    half the beam along the boat, as (y, x)
    deck    height of the main deck and the rubber fender along it
    stern   the hull's outline from the waterline up to the deck
    transom where the deck between the hulls ends
    stem    where the bow meets the water (y, x); the deck above it is square
    tunnel  height of the arch between the hulls
    """

    def __init__(self, length, plan, deck, stern, transom, stem, tunnel, hull, curves, colors=(GREEN, AZURE, BLUE), boot=.14, lean=.05, paint=None):
        super().__init__(length)
        self.plan, self.deck, self.lean = plan, deck, lean
        outer, inner = hull
        bow = between(plan, length)
        entry = length * .74
        keel = -.45

        def side(y, z):
            """The outside of a hull: from the fine waterline out to the edge of the deck."""
            up = max(0, min(1, z / deck))
            along = stem[0] + (length - stem[0]) * up
            fine = outer
            if y > entry:
                t = min(1, (y - entry) / (along - entry))
                fine = outer + (stem[1] - outer) * t ** 1.7
            return fine + (between(plan, y) - fine) * up ** .8

        slope = (length - stem[0]) / deck
        outline = [(stern[0][0], keel), *stern, (length, deck), (stem[0], 0), (stem[0] + slope * keel, keel)]
        under = [([(-9, keel - 1), (length + 9, keel - 1), (length + 9, boot), (-9, boot)], BOOT)]
        steps = [entry + (length - entry) * i / 5 for i in range(5)]
        for s in (-1, 1):
            self.skin(s, side, outline, (paint or bands(curves, length, colors)) + under, stations=steps)
            # The inside of the hull, up the arch to the middle.
            rows = []
            for y in [stern[0][0], transom, length * .5, entry, *steps[1:], length]:
                t = max(0, min(1, (y - entry) / (length - entry)))
                x = inner + (stem[1] - .4 - inner) * t ** 1.7
                arch = tunnel + (deck - .55 - tunnel) * t ** 2
                rows.append([(s * u, min(y, stem[0] + slope * z), z) for u, z in
                             ((x, keel), (x - .12 * (1 - t), arch * .62), (x - .75, arch), (0, arch))])
            faces = []
            for i, (a, b) in enumerate(zip(rows, rows[1:])):
                for j in range(3):
                    if i or j < 1:  # Aft of the transom there is a gap between the hulls.
                        ring = [a[j], b[j], b[j + 1], a[j + 1]]
                        faces.append((ring[::-1] if s > 0 else ring, INSIDE if j == 0 else STACK))
            # The blunt face of the bow, from the foot of the stem up to the deck.
            tip = rows[-1]
            half = (length * .5 + stem[0] * .5, deck / 2)
            front = [(s * bow, length, deck), (s * side(*half), *half), (s * stem[1], stem[0] + slope * keel, keel), *tip, (0, length, deck)]
            faces.append((front[::-1] if s > 0 else front, colors[-1]))
            # The stern: a transom on each hull and the platform or slope over it.
            foot = stern[0][0]
            faces.append(([(s * inner, foot, keel), (s * outer, foot, keel), (s * side(foot, stern[0][1]), *stern[0]), (s * inner, *stern[0])], WHITE))
            for a, b in zip(stern, stern[1:]):
                faces.append(([(s * inner, *a), (s * side(*a), *a), (s * side(*b), *b), (s * inner, *b)], WHITE))
            wall = [(s * inner, transom, tunnel * .62), (s * inner, transom, deck), (0, transom, deck), (0, transom, tunnel), (s * (inner - .75), transom, tunnel)]
            faces.append((wall if s > 0 else wall[::-1], WHITE))
            self.part(faces)
        self.floor(stern[-1][0], length, deck, DECK)

    def x(self, y, z):
        """Half the width of the house, which leans in a little as it rises."""
        return between(self.plan, y) - self.lean * max(0, z - self.deck)

    def floor(self, y0, y1, z, color, inset=0.0):
        ys = [y0, *[y for y, _ in self.plan if y0 < y < y1], y1]
        self.part([([(-self.x(a, z) + inset, a, z), (self.x(a, z) - inset, a, z), (self.x(b, z) - inset, b, z), (-self.x(b, z) + inset, b, z)], color)
                   for a, b in zip(ys, ys[1:])])

    def slab(self, y0, y1, z0, z1, color=WHITE, inset=0.0, nose=0.0):
        """A deck or roof right across the boat. `nose` cuts back the lower aft edge."""
        ys = [y0, *[y for y, _ in self.plan if y0 + nose < y < y1], y1]
        ring = [(-self.x(y, z1) + inset, y) for y in ys] + [(self.x(y, z1) - inset, y) for y in ys[::-1]]
        low = [(x, max(y, y0 + nose), z0) for x, y in ring]
        self.loft(low[::-1], [(x, y, z1) for x, y in ring][::-1], color)

    def across(self, points, colors):
        """Panels from side to side along (y, z) points, such as the sloping front."""
        self.part([([(-self.x(*a), *a), (self.x(*a), *a), (self.x(*b), *b), (-self.x(*b), *b)], color)
                   for a, b, color in zip(points, points[1:], colors)])

    def wall(self, y, z0, z1, glass=None, inset=0.0, top=None, panes=6, color=WHITE):
        """A wall across the boat, with a band of glass (z0, z1). `top` is y at z1, for a raked one."""
        top = y if top is None else top

        def at(z):
            return y + (top - y) * (z - z0) / (z1 - z0)
        cuts = [(z0, color), *([(glass[0], GLASS), (glass[1], color)] if glass else []), (z1, None)]
        faces = []
        for (a, shade), (b, _) in zip(cuts, cuts[1:]):
            u, v = self.x(at(a), a) - inset, self.x(at(b), b) - inset
            n = panes if shade == GLASS else 1
            for i in range(n):
                p, q = i / n * 2 - 1, (i + 1) / n * 2 - 1
                if n > 1:
                    q -= .02
                    faces.append(([(u * q, at(a), a), (u * (q + .02), at(a), a), (v * (q + .02), at(b), b), (v * q, at(b), b)], MULLION))
                faces.append(([(u * p, at(a), a), (u * q, at(a), a), (v * q, at(b), b), (v * p, at(b), b)], shade))
        self.part(faces)

    def house(self, outline, paints=(), holes=(), bulwarks=()):
        """Both sides above the deck. Bulwarks are (y0, y1) spans open to a deck, which get an inside face and a cap."""
        stations = [y for y, _ in self.plan[1:-1]]
        for s in (-1, 1):
            self.skin(s, self.x, outline, paints, holes, stations)
            for y0, y1 in bulwarks:
                self.skin(-s, lambda y, z: -self.x(y, z) + THICK, outline, (), holes, stations,
                          only=[(y0, self.deck - 1), (y1, self.deck - 1), (y1, 30), (y0, 30)])
                caps = []
                for a, b in zip(outline, outline[1:] + outline[:1]):
                    if a[1] <= self.deck + .01 and b[1] <= self.deck + .01:
                        continue
                    if min(a[0], b[0]) >= y1 or max(a[0], b[0]) <= y0:
                        continue
                    ends = []
                    for p, q in ((a, b), (b, a)):
                        t = 0
                        if p[0] < y0 or p[0] > y1:
                            t = ((y0 if p[0] < y0 else y1) - p[0]) / (q[0] - p[0])
                        ends.append((p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t))
                    a2, b2 = ends
                    shade = WHITE
                    for polygon, color in paints:
                        if color in (GREEN, AZURE, BLUE) and inside(((a2[0] + b2[0]) / 2, (a2[1] + b2[1]) / 2 - .05), polygon):
                            shade = color
                    ring = [(s * self.x(*a2), *a2), (s * self.x(*b2), *b2), (s * (self.x(*b2) - THICK), *b2), (s * (self.x(*a2) - THICK), *a2)]
                    caps.append((ring if s < 0 else ring[::-1], shade))
                self.part(caps)

    def fender(self, y0, y1, z=None, height=.16):
        """The rubber strip along the edge of the deck."""
        z = (self.deck if z is None else z) + .03
        y0, y1 = y0 + .03, y1 - .03
        ys = [y0, *[y for y, _ in self.plan if y0 < y < y1], y1]
        for s in (-1, 1):
            for a, b in zip(ys, ys[1:]):
                u, v = between(self.plan, a), between(self.plan, b)
                self.loft([(s * (u - .1), a, z - height), (s * (u + .12), a, z - height), (s * (u + .12), a, z), (s * (u - .1), a, z)],
                          [(s * (v - .1), b, z - height), (s * (v + .12), b, z - height), (s * (v + .12), b, z), (s * (v - .1), b, z)], RUBBER)

    def wheelhouse(self, y0, y1, half, z, glass, top, round_=1.6, lean=.55, back=.6, eave=.35, sill=WHITE):
        """A glazed box with a curved front. `lean` is how far the front leans out (or in, below zero)."""
        def ring(grow, push, height, tail):
            # Aft corner, forward along the side, then round the front.
            curve = [(1, -round_), (.93, -round_ * .45), (.68, -round_ * .1), (.3, 0)]
            right = [(half + grow, y0 - tail)] + [((half + grow) * u, y1 + push + v) for u, v in curve]
            return [(x, y, height) for x, y in right] + [(-x, y, height) for x, y in right[::-1]]
        self.loft(ring(0, 0, z, 0), ring(0, 0, glass[0], 0), sill, False)
        # Red to port and green to starboard, on the wings, and a white light over the stern.
        self.lamp("port", -half - .35, y1 - round_ - .5, top + .1)
        self.lamp("starboard", half + .35, y1 - round_ - .5, top + .1)
        self.lamp("stern", 0, 1, z)
        a, b = ring(-.03, 0, glass[0], 0), ring(-.03 + max(0, lean) * .3, lean, glass[1], 0)
        self.loft(a, b, GLASS, False)
        for p, q in zip(a, b):
            self.tube(p, q, .06, WHITE, 3)
        for i in (0, len(a) - 1):
            for t in (.33, .66):
                j = 1 if i == 0 else len(a) - 2
                self.tube(Vector(a[i]).lerp(Vector(a[j]), t), Vector(b[i]).lerp(Vector(b[j]), t), .06, WHITE, 3)
        self.loft(ring(eave * .6, lean + eave * .6, glass[1], back), ring(eave, lean + eave, (glass[1] + top) / 2, back), WHITE)
        self.loft(ring(eave, lean + eave, (glass[1] + top) / 2, back), ring(eave * .2, lean, top, back - .1), WHITE)

    def mast(self, y, z, top, rake=0.0, radius=.14, radars=2):
        """A mast with its yard, lights and radar scanners. `rake` is how far aft the top sits."""
        def at(t):
            return Vector((0, y - rake * t, z + (top - z) * t))
        self.tube(at(-.02), at(1), radius * 1.5, WHITE, 6, end=radius * .7)
        self.box((-.75, .75), (y - rake - .08, y - rake + .08), (top - .1, top + .06), WHITE)
        for x in (-.6, 0, .6):
            self.tube((x, y - rake, top), (x, y - rake, top + .28), .09, WHITE, 5, True)
        self.lamp("mast", 0, y - rake, top + .4)
        for i in range(radars):
            t = .3 + .2 * i
            foot = at(t)
            self.box((-.09, .09), (foot.y - .05, foot.y + .95), (foot.z - .12, foot.z), WHITE)
            self.tube((0, foot.y + .8, foot.z - .06), (0, foot.y + .8, foot.z + .25), .12, WHITE, 5)
            self.box((-1.0, 1.0), (foot.y + .7, foot.y + .9), (foot.z + .22, foot.z + .38), WHITE)

    def raft(self, x, y, z, length=1.5, radius=.42, along=True):
        """A life raft canister lying on its cradle."""
        d = Vector((0, length / 2, 0)) if along else Vector((length / 2, 0, 0))
        at = Vector((x, y, z + radius + .12))
        self.tube(at - d, at + d, radius, WHITE, 8, True)
        self.box((x - .2, x + .2), (y - .2, y + .2), (z - .04, z + .3), METAL)

    def light(self, x, y, z):
        """A searchlight on the wheelhouse roof."""
        self.tube((x, y, z - .15), (x, y, z + .3), .07, WHITE, 5)
        self.tube((x, y - .2, z + .42), (x, y + .25, z + .42), .22, WHITE, 6, True)

    def foredeck_rail(self, y0, z=None, height=1.05):
        z = self.deck if z is None else z
        y1 = self.length - .18

        def edge(y):
            return between(self.plan, y) - .14
        self.rail([(edge(y0), y0, z), (edge(y1), y1, z), (-edge(y1), y1, z), (-edge(y0), y0, z)], height, 3)


def inside(p, polygon):
    hit = False
    for (a, b), (c, d) in zip(polygon, polygon[1:] + polygon[:1]):
        if (b > p[1]) != (d > p[1]) and p[0] < (c - a) * (p[1] - b) / (d - b) + a:
            hit = not hit
    return hit


def gemini():
    """Gemini, Pisces, Scorpio, Taurus. 35.9 by 8.8 m."""
    L = 35.9
    b = Catamaran(L, [(0, 4.4), (25, 4.4), (30, 4.15), (33.5, 3.75), (L, 3.45)], 2.35,
                  [(0, 0), (1.35, 2.2), (1.45, 2.35)], 1.5, (34.7, 3.0), 1.45, (4.15, 2.35),
                  [[(2.4, .14), (9, .8), (17.2, 2.4)], [(7, .14), (13, 1.1), (20.5, 2.4)], [(15, .14), (22, 1.35), (27.8, 2.4)]])
    b.house([(1.45, 2.35), (2.0, 3.05), (7.2, 3.05), (7.5, 4.6), (3.9, 4.6), (4.5, 5.85), (9.0, 5.85), (9.4, 7.55), (22.9, 7.55),
             (24.7, 7.05), (27.7, 5.9), (29.7, 5.0), (31.7, 4.25), (33.8, 3.55), (35.4, 2.95), (L, 2.35)],
            [([(28.2, 4.45), (30.2, 5.1), (40, 5.1), (40, 2.3), (27.4, 2.3), (28.4, 3.4), (28.9, 4.3)], GREEN),
             ([(29.0, 4.25), (30.6, 4.95), (40, 4.95), (40, 2.3), (23.2, 2.3), (25.3, 3.1), (29.0, 3.3)], AZURE),
             ([(29.8, 3.4), (31.9, 4.3), (40, 4.3), (40, 2.3), (28.2, 2.3)], BLUE),
             ([(19.6, 2.35), (24.2, 3.1), (28.4, 3.1), (28.4, 2.35)], AZURE), ([(17.0, 2.35), (23.2, 3.1), (25.6, 3.1), (20.4, 2.35)], GREEN),
             ([(7.4, 3.25), (25.6, 3.25), (25.6, 4.45), (7.7, 4.45)], GLASS), *panes(7.4, 25.6, 3.25, 4.45, 9),
             ([(25.9, 2.5), (27.3, 2.5), (27.3, 4.45), (25.9, 4.45)], MULLION),
             ([(27.6, 3.3), (30.3, 3.35), (29.6, 3.8), (27.6, 4.45)], GLASS),
             ([(9.3, 5.95), (23.6, 5.75), (21.5, 6.75), (19.3, 7.1), (9.5, 7.1)], GLASS), *panes(9.4, 18.4, 5.95, 7.1, 5)],
            bulwarks=[(1.4, 7.2), (29.7, L), (3.9, 9.0)])
    b.slab(3.9, 9.4, 4.55, 4.8)
    b.across([(22.3, 7.6), (24.7, 7.05), (27.7, 5.9), (29.7, 5.0)], [WHITE] * 3)
    b.slab(6.8, 22.9, 7.45, 7.62)
    b.wall(7.5, 2.35, 4.6, (3.25, 4.4), .1)
    b.wall(9.3, 4.8, 7.5, (5.8, 7.0), .1)
    b.wall(28.6, 2.35, 5.4, (3.3, 4.6), .1)
    b.fender(1.5, L)
    b.wheelhouse(17.4, 22.4, 2.7, 7.55, (7.85, 8.9), 9.2, back=1.0)
    b.mast(17.6, 9.05, 13.1)
    b.light(1.6, 21.7, 9.15)
    for s in (-1, 1):
        # The swept blue exhaust fins.
        fin = [(9.9, 7.5), (13.1, 7.5), (11.2, 9.75), (9.3, 9.75)]
        b.loft([(s * 3.55 - .28, *p) for p in fin], [(s * 3.55 + .28, *p) for p in fin], AZURE)
        for y in (7.2, 8.7):
            b.tube((s * 3.7, y, 4.75), (s * 3.7, y, 7.5), .07, WHITE)
            b.tube((s * 3.9, y - 2.5, 2.3), (s * 3.9, y - 2.5, 4.6), .07, WHITE)
        b.raft(s * 3.4, 5.4, 5.75 - .95)
        b.rail([(s * 4.2, 4.6, 5.8), (s * 4.2, 9.0, 5.8)], .45, 1)
        b.rail([(s * 4.28, 2.1, 3.0), (s * 4.28, 7.1, 3.0)], .4, 1)
    b.rail([(-4.2, 4.55, 5.8), (4.2, 4.55, 5.8)], .45, 1)
    b.part([([(-4.2, 4.5, 5.85), (4.2, 4.5, 5.85), (4.2, 3.95, 4.62), (-4.2, 3.95, 4.62)], WHITE)])
    b.foredeck_rail(33.2)
    return b


def hydrus():
    """Hydrus, Cetus, Argo, Carina. 41 by 11.5 m."""
    L = 41.0
    b = Catamaran(L, [(0, 5.65), (30, 5.65), (35, 5.4), (39, 5.0), (L, 4.75)], 1.8,
                  [(0, 0), (.1, .95), (.6, 1.55), (.9, 1.8)], 2.6, (40.9, 4.4), 1.35, (5.45, 3.0),
                  [[(14.2, .14), (17.6, .85), (20.8, 1.85)], [(22.0, .14), (26.4, 1.85)], [(27.0, .14), (31.9, 1.85)]])
    b.house([(.9, 1.8), (1.2, 3.05), (3.7, 3.05), (4.9, 4.4), (9.8, 4.4), (9.8, 4.55), (2.2, 4.55), (3.0, 5.8), (9.7, 5.8), (10.9, 7.1), (11, 7.55), (28.1, 7.6),
             (29.1, 6.95), (35.6, 4.95), (37.5, 4.15), (39.4, 3.65), (40.5, 3.05), (40.9, 2.2), (L, 1.8)],
            [([(21.2, 1.7), (24.7, 3.05), (31.5, 3.05), (28.2, 1.7)], GREEN), ([(26.6, 1.7), (29.7, 3.05), (37, 3.05), (33, 1.7)], AZURE),
             ([(28.2, 4.5), (31.2, 6.6), (34.2, 5.6), (32.3, 4.5)], GREEN),
             ([(32.3, 4.5), (33.7, 5.8), (40, 4.6), (40, 3.0), (34.5, 3.0)], AZURE),
             ([(31.6, 1.7), (35.7, 3.05), (36.7, 4.6), (44, 4.6), (44, 1.7)], BLUE),
             ([(6.4, 4.12), (9.8, 3.55), (9.8, 4.4), (5.0, 4.4)], GLASS),
             ([(12.4, 3.05), (34.9, 3.1), (34.9, 4.4), (12.4, 4.4)], GLASS), *panes(12.4, 34.9, 3.1, 4.4, 11),
             ([(35.3, 3.2), (38.1, 3.3), (36.8, 3.95), (35.3, 4.3)], MULLION),
             ([(9.8, 1.95), (12.1, 1.95), (12.1, 4.4), (9.8, 4.4)], DECK), ([(25.1, 1.95), (27.2, 1.95), (27.2, 4.4), (25.1, 4.4)], GLASS),
             ([(10.1, 5.85), (26, 5.85), (28.4, 6.05), (30.2, 6.25), (28, 6.85), (24.2, 7.1), (14.6, 7.1), (12.4, 6.7)], GLASS), *panes(14, 25, 5.85, 7.1, 6)],
            bulwarks=[(.8, 9.0), (35.0, L), (2.2, 9.7)])
    b.slab(2.2, 11.0, 4.5, 4.75)
    b.slab(5.6, 28.1, 7.5, 7.66)
    b.across([(28.0, 7.62), (29.1, 6.95), (35.6, 4.95)], [WHITE] * 2)
    b.wall(8.8, 1.8, 4.55, (2.9, 4.2), .1)
    b.wall(11.0, 4.75, 7.55, (5.7, 7.0), .1)
    b.wall(34.2, 1.8, 5.4, (3.0, 4.5), .1, panes=8)
    b.fender(1.0, 33.4)
    b.fender(33.4, L, 2.05)
    b.wheelhouse(22.8, 28.0, 3.9, 7.6, (7.85, 8.85), 9.15, round_=1.3, lean=.75, back=.7)
    b.mast(22.9, 9.0, 13.1)
    for s in (-1, 1):
        # Hooded exhaust stacks.
        hood = [(6.2, 7.6), (7.6, 7.6), (7.6, 8.5), (7.2, 9.0), (6.5, 9.2), (6.0, 9.25), (6.2, 8.8)]
        b.loft([(s * 4.2 - .5, *p) for p in hood], [(s * 4.2 + .5, *p) for p in hood], STACK)
        b.box((s * 4.2 - .5, s * 4.2 + .5), (6.2, 7.6), (4.7, 7.55), STACK)
        b.raft(s * 5.0, 3.9, 4.75)
        b.raft(s * 2.7, 39.9, 1.9, 1.9, .48, False)
        b.light(s * 3.3, 27.4, 9.1)
        b.rail([(s * 5.35, 3.1, 5.75), (s * 5.35, 9.6, 5.75)], .4, 1)
        b.rail([(s * 5.5, 1.3, 3.0), (s * 5.5, 3.6, 3.0)], .35, 1)
    b.rail([(-5.35, 3.05, 5.75), (5.35, 3.05, 5.75)], .4, 1)
    b.part([([(-5.4, 3.0, 5.8), (5.4, 3.0, 5.8), (5.45, 2.25, 4.57), (-5.45, 2.25, 4.57)], WHITE)])
    stern_panel(b, 2.6, 3.0, 1.35, 3.05, 3.0)
    b.foredeck_rail(39.2)
    return b


def stern_panel(b, y, top, low, high, inner):
    """The panel between the hulls, with the blue arch the fleet carries on its stern."""
    faces = []
    for x0, x1, color in ((-inner, -inner * .74, GREEN), (-inner * .74, -inner * .5, AZURE), (-inner * .5, inner * .5, BLUE),
                          (inner * .5, inner * .74, AZURE), (inner * .74, inner, GREEN)):
        faces.append(([(x0 * 1.15, y - .05, low), (x1 * 1.15, y - .05, low), (x1 * .8, top, high), (x0 * .8, top, high)], color))
    b.part(faces)
    b.box((-inner * .8, inner * .8), (top + .03, top + .03 + THICK), (b.deck - .05, high), WHITE)


def pyxis():
    """Pyxis, Vela, Lyra. 41 by 12 m."""
    L = 41.0
    b = Catamaran(L, [(0, 5.9), (28, 5.9), (34, 5.6), (38.5, 5.1), (L, 4.7)], 2.5,
                  [(0, 0), (0, 2.5)], .05, (38.9, 4.1), 1.5, (5.55, 3.0),
                  [[(-1, .85), (8, .92), (13, 1.3), (17, 1.9), (20, 2.55)], [(-1, .62), (10, .68), (15, 1.05), (19, 1.75), (22.4, 2.55)],
                   [(5, .14), (13, .45), (18, 1.0), (22.5, 1.75), (26.3, 2.55)]])
    b.house([(0, 2.5), (0, 3.45), (10.0, 3.45), (10.2, 4.9), (2.0, 4.9), (2.0, 5.5), (9.6, 5.5), (10, 8.15), (25.6, 8.2), (27.6, 7.9), (30, 7.1), (32.3, 6.2), (34.4, 5.4),
             (36.6, 4.75), (38.6, 4.0), (40.2, 3.1), (L, 2.5)],
            [([(20.9, 2.4), (25.6, 3.45), (29.2, 4.95), (31.4, 6.7), (34.5, 5.6), (30, 3.4), (24, 2.4)], GREEN),
             ([(23.2, 2.4), (28.6, 3.45), (32.2, 4.9), (33.8, 5.9), (46, 5.9), (46, 2.4)], AZURE),
             ([(27.2, 2.4), (31.8, 3.4), (34.6, 4.9), (36.0, 5.5), (46, 5.5), (46, 2.4)], BLUE),
             ([(12.4, 3.55), (22.4, 3.55), (22.4, 4.85), (12.4, 4.85)], GLASS), *panes(12.4, 22.4, 3.55, 4.85, 5),
             ([(25.1, 3.55), (33.0, 3.55), (33.7, 4.0), (33.2, 4.85), (25.1, 4.85)], GLASS), *panes(25.1, 33.0, 3.55, 4.85, 4),
             ([(34.3, 3.8), (36.4, 3.8), (35.2, 4.75), (34.2, 4.6)], GLASS),
             ([(22.8, 2.55), (24.7, 2.55), (24.7, 4.9), (22.8, 4.9)], DECK), ([(11.0, 3.5), (11.9, 3.5), (11.9, 5.1), (11.0, 5.1)], STACK),
             ([(10.9, 6.2), (23.4, 6.2), (22.9, 7.5), (10.9, 7.5)], GLASS), *panes(10.9, 23.2, 6.2, 7.5, 6)],
            bulwarks=[(0, 10.0), (34.0, L), (2.0, 9.6)])
    b.slab(2.0, 10.4, 4.85, 5.1)
    b.slab(7.0, 25.8, 8.05, 8.25)
    b.across([(25.4, 8.22), (27.6, 7.9), (30, 7.1), (32.3, 6.2), (34.4, 5.4)], [WHITE] * 4)
    b.wall(10.2, 2.5, 4.9, (3.4, 4.6), .1, color=WHITE)
    b.wall(9.9, 5.1, 8.1, (6.0, 7.3), .1)
    b.wall(35.6, 2.5, 5.45, (3.6, 4.85), .3, top=34.0, panes=8)
    b.fender(0, L)
    b.wheelhouse(20.6, 27.4, 3.4, 8.15, (8.45, 9.55), 10.0, round_=2.0, lean=.25, back=.3, eave=.3)
    b.mast(23.6, 9.85, 13.6, rake=1.7, radius=.2)
    b.light(0, 26.6, 9.95)
    for s in (-1, 1):
        b.raft(s * 5.0, 3.0, 5.1)
        b.raft(s * 5.0, 4.9, 5.1)
        b.tube((s * 4.3, -.9, .75), (s * 4.3, .3, .75), .25, STACK, 7, True)
        for y in (3.5, 6.8):
            b.tube((s * 5.6, y, 2.45), (s * 5.6, y, 4.9), .08, WHITE)
        b.tube((s * 5.3, 7.4, 5.05), (s * 5.3, 7.4, 8.1), .08, WHITE)
        b.rail([(s * 5.6, 2.1, 5.45), (s * 5.6, 9.5, 5.45)], .7, 2)
    b.rail([(-5.6, 2.1, 5.05), (5.6, 2.1, 5.05)], 1.1, 3)
    b.box((-5.8, 5.8), (0, THICK), (2.45, 3.45), WHITE)
    b.foredeck_rail(36.6)
    return b


def dorado(enclosed=False):
    """Dorado, Delphinus, Karl, Zalophus. 42 by 10.5 m.

    The seats aft of the wheelhouse are open under its roof on Dorado and Delphinus. On Karl and
    Zalophus they are `enclosed`, and a long bar stands on the deck behind them."""
    L = 42.0
    b = Catamaran(L, [(0, 5.15), (30, 5.15), (35, 4.9), (39, 4.45), (L, 3.9)], 1.75,
                  [(0, 0), (0, .85), (1.0, .95), (1.1, 1.75)], 2.6, (41.4, 3.5), 1.2, (4.85, 2.1),
                  [[(1.4, .14), (10, .6), (16, 1.2), (20, 1.8)], [(8.6, .14), (17, .7), (24.8, 1.8)], [(18, .14), (26.5, .9), (31, 1.8)]])
    b.house([(1.1, 1.75), (2.3, 2.95), (14.7, 2.95), (14.7, 5.4), (20, 5.75), (29.9, 5.85), (33.2, 5.3), (35.6, 4.85), (37.8, 4.4),
             (39.6, 3.95), (41.2, 3.45), (41.9, 2.9), (L, 1.75)],
            [([(19.4, 1.7), (25.0, 2.95), (29, 2.95), (25, 1.7)], GREEN), ([(24.0, 1.7), (28.6, 2.95), (38, 2.95), (31, 1.7)], AZURE),
             ([(31.4, 4.35), (33.0, 5.5), (36.4, 5.0), (35.2, 4.35)], GREEN), ([(35.2, 4.35), (35.6, 5.1), (45, 4.8), (45, 2.9), (34, 2.9)], AZURE),
             ([(30.0, 1.7), (36.5, 2.95), (37.8, 4.55), (46, 4.55), (46, 1.7)], BLUE),
             ([(15.8, 3.05), (24.7, 3.05), (24.7, 4.3), (15.8, 4.3)], GLASS), *panes(15.8, 24.7, 3.05, 4.3, 6),
             ([(28.5, 3.05), (37.4, 3.05), (37.4, 4.1), (36.8, 4.3), (28.5, 4.3)], GLASS), *panes(28.5, 37.4, 3.05, 4.3, 6),
             ([(25.0, 1.9), (28.1, 1.9), (28.1, 4.3), (25.0, 4.3)], DECK), ([(25.5, 2.2), (27.6, 2.2), (27.6, 4.0), (25.5, 4.0)], GLASS)],
            bulwarks=[(1.0, 14.7), (37.4, L)])
    # The open upper deck is narrower than the hull; the cabin under it steps in too.
    b.slab(3.2, 14.9, 4.5, 4.95, inset=1.45, nose=.5)
    b.box((-3.3, 3.3), (6.9, 14.8), (1.7, 4.55), WHITE)
    for s in (-1, 1):
        x = s * 3.32
        for y0, y1 in ((8.4, 9.8), (10.4, 11.4), (12.2, 13.8)):
            ring = [(x, y0, 2.6), (x, y1, 2.6), (x, y1, 4.1), (x, y0, 4.1)]
            b.part([(ring if s > 0 else ring[::-1], GLASS)])
        b.tube((s * 3.4, 3.9, 1.7), (s * 3.4, 3.9, 4.6), .08, METAL)
        b.raft(s * 4.2, 15.8, 5.35)
        b.rail([(s * 3.6, 3.5, 4.95), (s * 3.6, 14.8, 4.95)], 1.05, 3)
        b.rail([(s * 4.95, 2.6, 2.9), (s * 4.95, 14.4, 2.9)], .4, 1)
        b.light(s * 2.6, 29.0, 7.55)
        # The white arch that sweeps down from the roof.
        arch = [(15.8, 5.3), (17.6, 5.45), (21.6, 7.15), (19.6, 7.15), (18.2, 6.4)]
        b.loft([(s * 3.95 - .12, *p) for p in arch], [(s * 3.95 + .12, *p) for p in arch], WHITE)
    b.rail([(-3.6, 3.5, 4.95), (3.6, 3.5, 4.95)], 1.05, 3)
    b.wall(6.82, 1.8, 4.55, (2.5, 4.1), 1.9)
    b.floor(14.7, 20.0, 5.45, DECK)
    b.wall(14.72, 1.75, 5.44, None, .02)
    b.across([(20.0, 5.78), (30.0, 5.86), (33.2, 5.3), (35.6, 4.85), (37.8, 4.4)], [WHITE, WHITE, GREEN, AZURE])
    b.wall(37.4, 1.75, 4.48, (2.7, 4.1), .1, panes=7)
    b.fender(1.6, 38.6)
    if enclosed:
        b.wheelhouse(16.7, 30.2, 3.95, 5.45, (5.95, 7.0), 7.45, round_=3.2, lean=.6, back=.7, eave=.35)
        for x in (-1.5, 1.5):
            b.box((x - .55, x + .55), (16.6, 16.72), (5.45, 7.05), WHITE)
            b.box((x - .35, x + .35), (16.56, 16.6), (6.1, 6.85), GLASS)
        b.box((-.55, .55), (6.6, 13.6), (4.95, 5.9), GLASS)
        b.box((-.8, .8), (6.3, 13.9), (5.9, 6.02), WHITE)
        b.box((-.7, .7), (6.3, 6.6), (4.95, 5.9), WHITE)
    else:
        b.wheelhouse(20.4, 30.2, 3.95, 5.7, (5.95, 7.0), 7.45, round_=3.2, lean=.6, back=4.4, eave=.35)
    b.mast(23.8, 7.35, 11.3, radars=2)
    for s in (-1, 1):
        b.tube((s * .7, 23.0, 7.4), (0, 23.8, 9.6), .06, WHITE)
    stern_panel(b, 2.6, 3.0, 1.2, 2.95, 2.1)
    for s in (-1, 1):
        b.box((min(s * 1.6, s * 5.0), max(s * 1.6, s * 5.0)), (3.0, 3.0 + THICK), (1.7, 2.95), WHITE)
    b.foredeck_rail(40.6)
    return b


def intintoli():
    """Intintoli and Mare Island. 41.3 m; the beam is measured from photographs."""
    L = 41.3
    b = Catamaran(L, [(0, 5.3), (29, 5.3), (34, 5.0), (38.5, 4.45), (L, 4.0)], 2.55,
                  [(0, 0), (0, 2.55)], .05, (39.1, 3.5), 1.6, (5.0, 2.7),
                  [[(-1, 1.2), (8, 1.25), (15, 1.6), (19, 2.05), (22.4, 2.6)], [(-1, .85), (10, .95), (16.3, 1.35), (20.5, 1.95), (23.8, 2.6)],
                   [(15.5, .14), (21, .45), (24.6, .95), (29.6, 2.6)]])
    b.house([(0, 2.55), (0, 3.55), (8.6, 3.55), (8.8, 5.0), (1.6, 5.0), (1.8, 5.45), (6.4, 5.45), (6.6, 7.9), (24.2, 8.0), (27.2, 7.45), (30.9, 6.3), (34.0, 5.35),
             (36.2, 4.75), (38.4, 4.0), (40.2, 3.2), (L, 2.55)],
            [([(23.0, 2.5), (26.0, 3.5), (28.6, 4.8), (30.6, 6.6), (34.2, 5.5), (31, 3.5), (26, 2.5)], GREEN),
             ([(25.6, 2.5), (29.3, 3.5), (31.4, 4.8), (33.0, 6.0), (46, 6.0), (46, 2.5)], AZURE),
             ([(30.6, 2.5), (33.2, 3.5), (35.0, 4.6), (36.2, 5.4), (46, 5.4), (46, 2.5)], BLUE),
             *windows(13.5, 22.6, 3.6, 4.65, 7), *windows(25.5, 33.4, 3.6, 4.65, 6), ([(33.5, 3.6), (34.7, 3.6), (33.5, 4.6)], GLASS),
             ([(35.2, 3.85), (37.4, 3.95), (36.2, 4.55)], GLASS), ([(23.0, 2.6), (25.1, 2.6), (25.1, 4.9), (23.0, 4.9)], DECK),
             ([(12.1, 3.6), (13.1, 3.6), (13.1, 5.1), (12.1, 5.1)], STACK), *windows(8.4, 24.4, 6.4, 7.35, 12)],
            bulwarks=[(0, 8.6), (33.8, L), (1.6, 6.4)])
    b.slab(1.6, 9.0, 4.95, 5.2)
    b.slab(4.4, 24.4, 7.8, 8.02)
    b.across([(24.0, 8.02), (27.2, 7.45), (30.9, 6.3), (34.0, 5.35)], [WHITE] * 3)
    b.wall(8.8, 2.55, 5.0, (3.5, 4.6), .1)
    b.wall(6.6, 5.2, 7.85, (6.1, 7.2), .1)
    b.wall(35.4, 2.55, 5.4, (3.6, 4.7), .3, top=33.6, panes=8)
    b.fender(0, L)
    b.wheelhouse(20.4, 28.0, 3.0, 7.6, (8.05, 9.05), 9.45, round_=1.8, lean=-1.3, back=.2, eave=.1)
    b.mast(22.8, 9.3, 12.9, rake=1.7, radius=.22)
    for s in (-1, 1):
        b.raft(s * 4.4, 3.4, 5.2)
        b.box((min(s * 4.0, s * 4.6), max(s * 4.0, s * 4.6)), (-.9, .2), (.55, .85), AZURE)
        for y in (2.0, 5.4):
            b.tube((s * 5.0, y, 2.5), (s * 5.0, y, 5.0), .08, WHITE)
        b.rail([(s * 5.05, 1.9, 5.4), (s * 5.05, 6.3, 5.4)], .7, 2)
        b.rail([(s * 5.2, .1, 3.5), (s * 5.2, 8.4, 3.5)], .4, 1)
    b.rail([(-5.05, 1.75, 5.15), (5.05, 1.75, 5.15)], .95, 3)
    b.box((-5.2, 5.2), (0, THICK), (2.5, 3.55), WHITE)
    b.foredeck_rail(37.2)
    return b


def peralta(livery=True):
    """Peralta. 37 by 10 m. Without the livery it stands for a boat with no model of its own."""
    L = 37.0
    curves = [[(3, .14), (11, .6), (17, 1.3), (20, 2.1), (21.4, 2.95)], [(9, .14), (16, .5), (20, 1.2), (23, 2.1), (24.4, 2.95)],
              [(16.5, .14), (22, .65), (25.5, 1.6), (28.6, 2.95)]]
    colors = (GREEN, AZURE, BLUE)
    if not livery:
        curves, colors = [[(-3, .3), (-3, 1.5)]], ("1762aa",)
    b = Catamaran(L, [(0, 4.95), (26, 4.95), (31, 4.75), (L, 4.3)], 2.95 if livery else 2.6, [(0, 0), (0, 2.95 if livery else 2.6)], .05,
                  (35.7, 3.7), 1.6, (4.7, 2.6), curves, colors)
    d = b.deck
    b.house([(0, d), (0, 3.4), (7.0, 3.4), (7.2, 4.95), (2.2, 4.95), (2.6, 6.35), (9.0, 6.35), (24.6, 6.35), (29.6, 4.75), (29.0, 4.6), (28.0, d)],
            [([(8.4, 3.2), (28.3, 3.2), (28.8, 4.6), (8.4, 4.6)], GLASS), *panes(8.4, 28.3, 3.2, 4.6, 9),
             ([(18.4, d), (20.0, d), (20.0, 4.6), (18.4, 4.6)], DECK)],
            bulwarks=[(0, 7.0), (2.2, 9.0)])
    b.slab(2.2, 7.4, 4.9, 5.15)
    b.across([(8.9, 6.33), (24.6, 6.35), (29.6, 4.75), (29.0, 4.6)], [WHITE] * 3)
    b.wall(7.2, d, 4.95, (3.4, 4.6), .1)
    b.wall(28.0, d, 4.7, (3.25, 4.55), 0, top=28.95, panes=8)
    b.fender(0, 20.5, 1.6)
    b.fender(20.0, 28.5, 2.3)
    b.fender(28.5, L, d)
    b.wheelhouse(9.0, 24.4, 4.35, 6.3, (6.45, 7.8), 8.1, round_=1.5, lean=.1, back=1.4, eave=.35)
    # The roof rises to a flat top.
    b.loft([(-4.2, 13, 8.0), (4.2, 13, 8.0), (4.2, 22.6, 8.0), (2.6, 24.4, 8.0), (-2.6, 24.4, 8.0), (-4.2, 22.6, 8.0)],
           [(-2.4, 14.5, 9.1), (2.4, 14.5, 9.1), (2.4, 19.6, 9.1), (1.6, 20.4, 9.1), (-1.6, 20.4, 9.1), (-2.4, 19.6, 9.1)], WHITE)
    b.mast(16.6, 9.0, 12.6)
    for s in (-1, 1):
        b.raft(s * 3.2, 10.9, 8.05, 1.4)
        b.tube((s * 4.6, 2.8, d - .05), (s * 4.6, 2.8, 4.95), .08, WHITE)
        b.rail([(s * 4.7, 2.7, 6.3), (s * 4.7, 8.9, 6.3)], .4, 1)
        b.rail([(s * 4.85, .1, 3.35), (s * 4.85, 6.8, 3.35)], .4, 1)
    b.part([([(-4.78, 2.6, 6.35), (4.78, 2.6, 6.35), (4.85, 2.22, 4.97), (-4.85, 2.22, 4.97)], WHITE)])
    b.box((-4.9, 4.9), (0, THICK), (d - .05, 3.4), WHITE)
    b.foredeck_rail(28.8)
    return b


def breeze():
    """Bay Breeze. The length and beam are measured from photographs."""
    L = 29.6
    b = Catamaran(L, [(0, 4.4), (20, 4.4), (25, 4.2), (L, 3.6)], 2.3, [(0, 0), (0, 2.3)], .05, (28.0, 3.0), 1.4, (4.1, 2.3),
                  [[(-1, .62), (4, .7), (9, 1.1), (13, 1.75), (15.4, 2.35)], [(-1, .3), (6, .4), (11, .9), (15, 1.7), (17.2, 2.35)],
                   [(8, .14), (15, .65), (19, 1.5), (22, 2.35)]])
    b.house([(0, 2.3), (0, 3.3), (5.4, 3.3), (5.7, 4.75), (3.2, 4.75), (3.6, 5.9), (8.4, 5.95), (18.2, 5.95), (21.6, 4.85), (24.6, 3.0), (25.4, 2.3)],
            [([(15.0, 2.2), (18.2, 3.25), (23, 3.25), (20, 2.2)], GREEN), ([(16.9, 2.2), (20.6, 3.25), (27, 3.25), (27, 2.2)], AZURE),
             ([(21.6, 2.2), (24.0, 3.05), (28, 3.05), (28, 2.2)], BLUE),
             ([(7.0, 3.35), (22.6, 3.35), (21.2, 4.6), (20.6, 4.7), (7.0, 4.65)], GLASS), *panes(7.0, 20.0, 3.35, 4.65, 7)],
            bulwarks=[(0, 5.4), (3.2, 8.4)])
    b.slab(3.2, 8.6, 4.7, 4.95)
    b.across([(8.3, 5.93), (18.2, 5.95), (21.6, 4.85)], [WHITE] * 2)
    b.wall(5.7, 2.3, 4.75, (3.3, 4.4), .1)
    b.wall(24.6, 3.0, 4.86, (3.2, 4.7), .05, top=21.6, panes=7)
    b.across([(24.6, 3.0), (25.4, 2.3)], [WHITE])
    b.fender(0, L)
    b.wheelhouse(9.0, 18.8, 3.5, 5.9, (6.1, 7.2), 7.75, round_=1.8, lean=-1.0, back=.2, eave=.3)
    b.mast(13.8, 7.6, 11.6)
    for s in (-1, 1):
        # The arch over the open deck behind the wheelhouse.
        b.tube((s * 3.2, 6.6, 4.9), (s * 3.2, 6.6, 7.3), .1, WHITE)
        b.raft(s * 1.6, 10.0, 7.6, 1.2)
        b.tube((s * 4.0, 3.6, 2.25), (s * 4.0, 3.6, 4.8), .07, WHITE)
        b.rail([(s * 4.15, 3.7, 5.85), (s * 4.15, 8.2, 5.85)], .5, 1)
        b.rail([(s * 4.3, .1, 3.25), (s * 4.3, 5.2, 3.25)], .5, 1)
    b.box((-3.4, 3.4), (6.4, 9.2), (7.2, 7.36), WHITE)
    b.part([([(-4.2, 3.6, 5.9), (4.2, 3.6, 5.9), (4.25, 3.22, 4.77), (-4.25, 3.22, 4.77)], WHITE)])
    b.box((-4.35, 4.35), (0, THICK), (2.25, 3.3), WHITE)
    b.foredeck_rail(25.0)
    return b


def woodstock():
    """The Oakland Alameda Water Shuttle. 45 feet; the beam is measured from photographs."""
    L, half = 13.7, 1.95
    b = Boat(L)
    deck = .85
    # The gray foredeck is set into the yellow deck. Laid over it, the two are too close for the depth buffer and flicker.
    side, fore, bow = half - .1, 11.1, L - .12
    for x, y, color in (((-half, half), (.35, fore), GOLD), ((-half, -side), (fore, L), GOLD), ((side, half), (fore, L), GOLD),
                        ((-side, side), (bow, L), GOLD), ((-side, side), (fore, bow), "4a5560")):
        b.box(x, y, (deck - .16, deck), color)
    for s in (-1, 1):
        # Round pontoons whose noses turn up under the deck.
        x = s * 1.35
        ring = [(math.cos(i * math.tau / 10), math.sin(i * math.tau / 10)) for i in range(10)]
        rows = [(.2, .42, .3), (.5, .46, .26), (11.9, .46, .26), (12.8, .36, .36), (13.35, .16, .55)]
        for (y0, r0, z0), (y1, r1, z1) in zip(rows, rows[1:]):
            b.loft([(x + u * r0, y0, z0 + v * r0) for u, v in ring], [(x + u * r1, y1, z1 + v * r1) for u, v in ring], BOOT)
        wall = lambda y, z: half
        solid = [(.4, deck - .05), (11.0, deck - .05), (11.0, 1.75), (6.6, 1.75), (6.6, 2.0), (4.75, 2.0), (4.75, 3.25), (.4, 3.25)]
        # Aft third: a closed side with one long window. Then the gate, then open rails.
        b.skin(s, wall, solid, [([(1.75, 2.2), (4.45, 2.2), (4.45, 2.95), (1.75, 2.95)], GLASS)], color=GOLD)
        b.skin(-s, lambda y, z: -half + .08, solid, color=GOLD)
        for y in (4.75, 6.6, 8.75, 10.98):
            b.box((s * (half - .05) - .05, s * (half - .05) + .05), (y - .05, y + .05), (deck, 3.25), GOLD)
        for z in (1.92, 2.09, 2.26):
            b.tube((s * (half - .05), 6.6, z), (s * (half - .05), 10.98, z), .04, GOLD)
        for i in range(8):
            y = 1.0 + i * 1.5
            b.tube((s * (half + .1), y, .5), (s * (half + .1), y + .95, .5), .17, RUBBER, 7, True)
        b.box((s * half - .06, s * half + .06), (.4, 12.9), (.6, .75), RUBBER)
        b.tube((s * (half - .12), L - .08, .1), (s * (half - .12), L - .08, 1.9), .1, RUBBER, 6, True)
        b.box((s * 1.0 - .22, s * 1.0 + .22), (-.05, .44), (.2, 1.35), BOOT)
        # Forward corner panels beside the helm.
        b.box((min(s * 1.35, s * half), max(s * 1.35, s * half)), (10.94, 11.02), (deck - .02, 2.05), GOLD)
    b.box((-half, half), (.4, .48), (deck - .05, 3.25), GOLD)
    b.box((-half + .15, half - .15), (4.7, 4.78), (deck - .02, 3.2), GOLD)
    # The helm: a yellow console with glass above.
    b.box((-.6, .6), (10.7, 11.75), (deck - .02, 1.95), GOLD)
    b.loft([(-.56, 10.75, 1.95), (.56, 10.75, 1.95), (.56, 11.7, 1.95), (-.56, 11.7, 1.95)],
           [(-.56, 10.75, 3.3), (.56, 10.75, 3.3), (.56, 11.95, 3.3), (-.56, 11.95, 3.3)], GLASS)
    for x in (-.58, .58):
        b.tube((x, 11.72, 1.9), (x, 11.97, 3.35), .05, GOLD)
    # A shallow curved roof with a tongue over the helm, out to the starboard side.
    arc = [(-half - .1, 3.22), (-1.3, 3.46), (-.45, 3.56), (.45, 3.56), (1.3, 3.46), (half + .1, 3.22)]
    under = [(x, z - .1) for x, z in arc[::-1]]
    b.loft([(x, .2, z) for x, z in arc + under][::-1], [(x, 11.2, z) for x, z in arc + under][::-1], ROOF)
    tongue = [(-.8, 3.5), (.45, 3.54), (1.3, 3.44), (half + .1, 3.2), (half + .1, 3.1), (1.3, 3.34), (.45, 3.42), (-.8, 3.38)]
    b.loft([(x, 11.1, z) for x, z in tongue][::-1], [(x, 12.3, z) for x, z in tongue][::-1], ROOF)
    b.tube((.5, 11.9, 3.5), (.5, 11.9, 4.0), .04, WHITE)
    b.lamp("mast", .5, 11.9, 4.1)
    b.lamp("port", -half - .15, 12.2, 2.9)
    b.lamp("starboard", half + .15, 12.2, 2.9)
    b.lamp("stern", 0, .1, 2.9)
    return b


# Golden Gate Ferry's boats. Lengths and beams are from its fleet page.
NAVY, SKY, SEA = "1b4fa8", "2f93d3", "2a63c4"
MARK_GREEN, MARK_RED = "3f8a3c", "b8322f"


def wave(sweep, crest, tail, deck):
    """The two-blue wave on the catamarans: up from the bow, along under the deck and out to the stern."""
    top = deck - .12
    arc = [(sweep, .2), (sweep - 1.6, .9), (sweep - 4.0, 1.5), (crest, top - .35)]
    return [([(-1, .2), (-1, 1.05), (tail, 1.35), (crest - 3, top), (crest + 2, top), (sweep - 3.2, 1.85), (sweep - .2, 1.1),
              (sweep + 1.4, .2), *arc, (crest - 4, 1.3), (tail + 3, .75), (tail + 1, .2)], SKY),
            ([(sweep + 1.4, .2), (sweep - .2, 1.1), (sweep - 3.0, 1.75), (sweep - 6.0, 2.1), (crest + 1, top - .25), (crest - 6, top - .75),
               (crest, top - .6), (sweep - 6.0, 1.45), *arc[1::-1]], NAVY),
            ([(tail + 1.5, .5), (tail + 5, .8), (tail + 8, 1.35), (tail + 4.8, 1.05), (tail + 4.4, .85)], NAVY)]


def spaulding():
    """Marin, Sonoma, San Francisco. 51.5 by 10.4 m: one hull, with a raised bow."""
    L = 51.5
    b = Catamaran.__new__(Catamaran)
    Boat.__init__(b, L)
    plan = [(0, 4.55), (4, 4.95), (12, 5.2), (28, 5.2), (34, 4.95), (39, 4.25), (43, 3.25), (47, 1.85), (50, .65), (L, .06)]
    b.plan, b.deck, b.lean = plan, 4.1, .03
    b.x = lambda y, z: between(plan, y) - .03 * max(0, z - 4.1)

    def sheer(y):
        return between([(0, 4.1), (34, 4.1), (42, 4.75), (L, 5.7)], y)

    def side(y, z):
        up = max(0, min(1, z / 3.4))
        wide = between([(0, 4.2), (10, 4.75), (26, 4.75), (33, 4.2), (39, 2.8), (43, 1.35), (45.4, .06), (L, .06)], y)
        return max(.05, wide + (between(plan, y) - wide) * up ** .9)

    ys = [0, 6, 12, 20, 28, 34, 38, 41, 44, 46, 48, 50, L]
    outline = [(0, -.45), (44.95, -.45), (45.4, 0), (L, 5.7), (47, 5.25), (42, 4.75), (38, 4.42), (34, 4.1), (0, 4.1)]
    paint = [([(-1, -1), (60, -1), (60, .2), (-1, .2)], BOOT),
             ([(-1, 1.55), (36.5, 1.85), (36.5, 2.75), (-1, 2.45)], SEA), ([(-1, 2.45), (36.5, 2.75), (36.5, 3.35), (-1, 3.05)], SKY),
             ([(41.6, 2.4), (54, 3.3), (54, 4.85), (41.6, 3.9)], SEA),
             ([(37.4, 3.55), (40.9, 3.8), (41.1, 4.55), (37.8, 4.3)], MARK_GREEN),
             ([(36.9, 2.35), (39, 2.75), (41.3, 2.45), (41.3, 3.45), (39, 3.72), (36.9, 3.35)], MARK_RED),
             ([(37.5, 1.45), (39.6, 1.55), (39.8, 2.4), (38.8, 2.5), (37.5, 2.15)], SEA),
             *[(ring, GLASS) for ring, _ in windows(3.0, 34.0, 1.75, 2.75, 22, .5)]]
    for s in (-1, 1):
        b.skin(s, side, outline, paint, stations=ys[1:-1])
        # The inside of the bow bulwark and its cap.
        rim = [34, 38, 41, 44, 46, 48, 49.3]
        faces = []
        for u, v in zip(rim, rim[1:]):
            a, c = max(0, between(plan, u) - THICK), max(0, between(plan, v) - THICK)
            wall = [(s * a, u, 4.05), (s * c, v, 4.05), (s * c, v, sheer(v)), (s * a, u, sheer(u))]
            cap = [(s * a, u, sheer(u)), (s * c, v, sheer(v)), (s * side(v, 5), v, sheer(v)), (s * side(u, 5), u, sheer(u))]
            faces += [(wall[::-1] if s > 0 else wall, WHITE), (cap[::-1] if s > 0 else cap, WHITE)]
        tip = [(0, 49.3, sheer(49.3)), (0, L, sheer(L)), (s * side(L, 5), L, sheer(L)), (s * side(49.3, 5), 49.3, sheer(49.3))]
        b.part(faces + [(tip[::-1] if s > 0 else tip, WHITE)])
        # The rubbing strake.
        for u, v in zip(ys[:7], ys[1:7]):
            p, q = side(u, 1.2), side(v, 1.2)
            b.loft([(s * (p - .1), u, 1.05), (s * (p + .14), u, 1.05), (s * (p + .14), u, 1.25), (s * (p - .1), u, 1.25)],
                   [(s * (q - .1), v, 1.05), (s * (q + .14), v, 1.05), (s * (q + .14), v, 1.25), (s * (q - .1), v, 1.25)], RUBBER)
    # Transom, decks and platform.
    b.part([([(-side(0, z), 0, z), (side(0, z), 0, z), (side(0, w), 0, w), (-side(0, w), 0, w)], c)
            for z, w, c in ((-.45, .2, BOOT), (.2, 1.55, WHITE), (1.55, 2.45, SEA), (2.45, 3.05, SKY), (3.05, 4.1, WHITE))])
    b.part([([(-between(plan, u) + .04, u, 4.05), (between(plan, u) - .04, u, 4.05), (between(plan, v) - .04, v, 4.05), (-between(plan, v) + .04, v, 4.05)], DECK)
            for u, v in zip([*ys[:-2], 48, 49.3], [*ys[1:-2], 48, 49.3])])
    b.box((-3.6, 3.6), (-.5, .1), (.45, .7), SKY)
    # The upper saloon, with its rounded break, and the roof over it.
    for s in (-1, 1):
        b.skin(s, lambda y, z: b.x(y, z) - .12, [(6.2, 4.0), (7.6, 6.9), (27.6, 6.9), (29.0, 6.7), (35.2, 6.45), (37.2, 4.0)],
               [*windows(8.6, 25.4, 4.95, 6.2, 11, .4), ([(28.2, 4.95), (28.7, 4.8), (36.0, 4.8), (34.9, 6.05), (28.7, 6.05), (28.2, 5.8)], GLASS),
                *panes(28.4, 35.4, 4.8, 6.05, 4)], stations=[12, 28, 34])
    b.wall(6.3, 4.0, 6.9, (4.9, 6.2), .14, top=7.6)
    b.wall(37.2, 4.0, 6.45, (4.75, 6.0), .14, top=35.2, panes=8)
    b.slab(5.6, 27.9, 6.86, 7.1, inset=-.02)
    b.slab(27.4, 36.0, 6.42, 6.96, SKY, inset=.05)
    # The top deck: a glazed shelter under a blue roof, open aft, with the wheelhouse ahead of it.
    b.box((-3.4, 3.4), (12.2, 25.4), (7.05, 7.75), WHITE)
    b.box((-3.34, 3.34), (12.3, 25.4), (7.75, 9.0), GLASS)
    for s in (-1, 1):
        for y in (12.3, 14.9, 17.5, 20.1, 22.7):
            b.box((min(s * 3.3, s * 3.42), max(s * 3.3, s * 3.42)), (y, y + .14), (7.7, 9.05), WHITE)
    b.box((-3.75, 3.75), (11.4, 26.2), (9.0, 9.2), SKY)
    b.wheelhouse(25.2, 30.6, 3.0, 6.9, (7.9, 9.0), 9.35, round_=1.5, lean=.45, back=.1, eave=.35)
    b.box((-4.6, 4.6), (26.2, 27.6), (6.9, 7.85), WHITE)
    b.mast(20.2, 9.15, 13.6, rake=.9, radius=.26)
    b.loft([(-.5, 17.6, 9.15), (.5, 17.6, 9.15), (.3, 22.6, 9.15), (-.3, 22.6, 9.15)],
           [(-.2, 18.9, 10.4), (.2, 18.9, 10.4), (.2, 20.6, 10.4), (-.2, 20.6, 10.4)], NAVY)
    b.light(1.9, 29.6, 9.3)
    b.light(-1.9, 29.6, 9.3)
    for s in (-1, 1):
        b.rail([(s * 4.95, 6.0, 7.08), (s * 5.0, 25.8, 7.08)], 1.0, 3)
        b.rail([(s * 4.45, .2, 4.08), (s * 4.85, 6.0, 4.08)], 1.0, 3)
        b.raft(s * 4.35, 23.0, 7.08)
        for i in range(2):
            b.box((min(s * .6, s * 3.4), max(s * .6, s * 3.4)), (8.0 + 1.7 * i, 8.5 + 1.7 * i), (7.05, 7.55), SEA)
            b.box((min(s * .6, s * 3.2), max(s * .6, s * 3.2)), (2.0 + 1.7 * i, 2.5 + 1.7 * i), (4.0, 4.55), SEA)
    b.rail([(-4.95, 6.0, 7.08), (4.95, 6.0, 7.08)], 1.0, 3)
    b.rail([(-4.45, .2, 4.08), (4.45, .2, 4.08)], 1.0, 3)
    b.tube((0, 49.4, 4.0), (0, 49.2, 8.2), .08, WHITE, 5)
    return b


def delnorte(L=41.25, extra=0.0):
    """Del Norte. 41.3 by 12 m. Napa and Golden Gate are 43.7 m, longer by `extra` in the saloon."""
    e = extra
    deck = 2.6
    b = Catamaran(L, [(0, 5.95), (27 + e, 5.95), (33 + e, 5.75), (38 + e, 5.3), (L, 4.9)], deck,
                  [(0, 0), (0, .7), (1.5, .8), (1.5, deck)], 1.6, (39.6 + e, 4.3), 1.5, (5.6, 3.0), [], (INSIDE,), .3, paint=wave(37.5 + e, 26 + e, 8, deck))
    b.house([(1.5, deck), (2.0, 3.5), (8.0, 3.5), (8.2, 5.1), (3.0, 5.1), (3.4, 5.9), (9.2, 5.9), (9.6, 7.9), (24.4 + e, 7.95), (27.5 + e, 7.55),
             (31.0 + e, 6.6), (34.4 + e, 5.35), (36.6 + e, 4.2), (37.6 + e, 3.5), (L - .3, 3.35), (L, deck)],
            [([(10.6, 3.45), (29.4 + e, 3.45), (28.2 + e, 4.85), (10.6, 4.85)], GLASS), *panes(10.6, 28.8 + e, 3.45, 4.85, 14, WHITE),
             ([(30.4 + e, 3.5), (33.6 + e, 3.5), (30.4 + e, 4.9)], GLASS),
             *windows(11.0, 21.6, 6.0, 7.2, 5, .35), ([(19.4, 5.3), (21.2, 5.3), (21.2, 7.3), (19.4, 7.3)], DECK),
             ([(21.9, 7.0), (26.4 + e, 7.2), (25.0 + e, 7.75), (21.9, 7.75)], SKY)],
            bulwarks=[(1.5, 8.0), (3.0, 9.4), (37.4 + e, L)])
    b.slab(3.0, 8.4, 5.05, 5.3)
    b.slab(6.6, 24.6 + e, 7.8, 8.0)
    b.across([(24.4 + e, 7.95), (27.5 + e, 7.55), (31.0 + e, 6.6), (34.4 + e, 5.35)], [WHITE] * 3)
    b.wall(8.2, deck, 5.1, (3.5, 4.8), .1)
    b.wall(9.5, 5.3, 7.85, (6.0, 7.2), .1)
    b.wall(35.6 + e, deck, 5.36, (3.5, 4.95), .3, top=34.3 + e, panes=9)
    b.fender(1.6, L)
    b.wheelhouse(20.4 + e, 26.2 + e, 3.9, 7.7, (8.1, 9.25), 9.7, round_=2.0, lean=-.7, back=.3, eave=.2)
    b.mast(22.0 + e, 9.55, 14.0, rake=1.2, radius=.24)
    b.light(1.4, 25.0 + e, 9.6)
    for i in range(6):
        for s in (-1, 1):
            b.box((min(s * .5, s * 1.35), max(s * .5, s * 1.35)), (10.4 + i * 1.5, 11.6 + i * 1.5), (7.95, 8.06), NAVY)
    for s in (-1, 1):
        b.raft(s * 5.0, 4.2, 5.25)
        b.raft(s * 5.0, 6.2, 5.25)
        for y in (3.6, 6.6):
            b.tube((s * 5.7, y, deck - .05), (s * 5.7, y, 5.15), .08, WHITE)
        b.tube((s * 5.6, 7.0, 5.2), (s * 5.6, 7.0, 7.9), .08, WHITE)
        b.rail([(s * 5.78, 3.4, 5.85), (s * 5.78, 9.0, 5.85)], .5, 1)
        b.rail([(s * 5.85, 2.1, 3.45), (s * 5.85, 7.8, 3.45)], .4, 1)
    b.rail([(-5.78, 3.2, 5.25), (5.78, 3.2, 5.25)], 1.1, 3)
    b.box((-5.8, 5.8), (1.5, 1.5 + THICK), (deck - .05, 3.5), WHITE)
    b.foredeck_rail(37.4 + e)
    return b


def mendocino():
    """Mendocino. 43 by 10.4 m."""
    L = 43.0
    deck = 2.7
    b = Catamaran(L, [(0, 4.9), (6, 5.15), (30, 5.15), (35, 4.95), (39.5, 4.5), (L, 4.0)], deck,
                  [(0, 0), (0, .9), (3.4, deck)], 3.2, (41.0, 3.4), 1.5, (4.85, 2.6), [], (INSIDE,), .2, paint=wave(39.5, 27, 8, deck))
    band = [(16.6, 3.4), (35.4, 3.4), (35.4, 4.55), (16.6, 4.55)]
    b.house([(3.4, deck), (4.2, 3.5), (9.6, 3.5), (9.8, 4.95), (5.0, 4.95), (5.0, 5.7), (10.0, 5.7), (10.2, 7.15), (9.4, 7.15), (9.7, 8.35), (19.6, 8.5),
             (26.8, 8.5), (31.2, 7.4), (31.6, 7.1), (30.4, 7.1), (30.4, 5.75), (36.2, 5.0), (37.2, 4.7), (35.8, 4.6), (35.8, 3.5), (L - .3, 3.75), (L, deck)],
            [(band, GLASS), *panes(16.6, 35.4, 3.4, 4.55, 8), ([(33.2, 3.0), (35.0, 3.0), (35.0, 4.7), (33.2, 4.7)], INSIDE),
             ([(11.6, 3.0), (15.6, 3.0), (15.6, 4.7), (11.6, 4.7)], DECK), ([(12.4, 3.4), (14.8, 3.4), (14.8, 4.5), (12.4, 4.5)], GLASS),
             ([(12.4, 6.0), (30.0, 6.0), (30.0, 7.0), (12.4, 7.0)], GLASS), *panes(12.4, 30.0, 6.0, 7.0, 8),
             ([(18.4, 5.4), (21.2, 5.4), (21.2, 7.4), (18.4, 7.4)], DECK)],
            bulwarks=[(3.4, 9.6), (5.0, 10.0), (36.0, L), (9.4, 19.6)])
    b.slab(5.0, 10.2, 4.9, 5.1)
    b.slab(9.4, 30.8, 7.1, 7.4)
    b.across([(26.8, 8.5), (31.2, 7.4), (31.6, 7.1), (30.4, 7.1)], [WHITE] * 3)
    b.across([(30.2, 5.8), (36.2, 5.0), (37.2, 4.7), (35.8, 4.6)], [WHITE] * 3)
    b.slab(19.4, 26.8, 8.3, 8.5)
    b.wall(9.8, deck, 4.95, (3.4, 4.6), .1)
    b.wall(10.2, 5.1, 7.15, (5.9, 6.9), .1)
    b.wall(19.5, 7.4, 8.4, None, .1)
    b.wall(30.4, 5.7, 7.12, (6.0, 7.0), .02, panes=8)
    b.wall(35.8, deck, 4.62, (3.4, 4.5), .02, panes=8)
    b.fender(3.4, L)
    b.wheelhouse(19.8, 26.0, 2.5, 8.45, (8.8, 9.8), 10.2, round_=1.7, lean=.35, back=.2, eave=.35)
    # The canopy over the top deck.
    b.box((-3.2, 3.2), (13.2, 19.9), (9.55, 9.7), WHITE)
    for s in (-1, 1):
        for y in (13.6, 16.6):
            b.tube((s * 3.0, y, 7.35), (s * 3.0, y, 9.6), .07, WHITE)
        b.tube((s * 4.7, 5.8, deck - .05), (s * 4.7, 5.8, 4.95), .08, WHITE)
        b.tube((s * 4.7, 8.2, deck - .05), (s * 4.7, 8.2, 4.95), .08, WHITE)
        b.rail([(s * 4.9, 9.6, 8.28), (s * 4.9, 19.4, 8.42)], .45, 1)
        b.rail([(s * 4.9, 5.1, 5.65), (s * 4.95, 9.8, 5.65)], .45, 1)
        b.rail([(s * 4.95, 4.3, 3.45), (s * 5.0, 9.4, 3.45)], .4, 1)
    b.rail([(-4.85, 9.6, 7.35), (4.85, 9.6, 7.35)], 1.3, 3)
    b.rail([(-4.85, 5.15, 5.05), (4.85, 5.15, 5.05)], 1.0, 3)
    b.mast(21.6, 10.05, 14.0, rake=1.4, radius=.22)
    b.light(1.2, 25.2, 10.1)
    b.box((-4.9, 4.9), (3.5, 3.5 + THICK), (deck - .05, 3.5), WHITE)
    b.foredeck_rail(37.2)
    return b


FLEET = {"gemini": gemini, "hydrus": hydrus, "pyxis": pyxis, "dorado": dorado, "karl": lambda: dorado(True),
         "intintoli": intintoli, "peralta": peralta,
         "breeze": breeze, "ferry": lambda: peralta(False), "woodstock": woodstock,
         "spaulding": spaulding, "delnorte": delnorte, "napa": lambda: delnorte(43.66, 2.41), "mendocino": mendocino}

if __name__ == "__main__":
    output = Path(sys.argv[sys.argv.index("--") + 1])
    names = sys.argv[sys.argv.index("--") + 2:] or FLEET
    output.mkdir(exist_ok=True, parents=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    lights = output / "boat-lamps.json"
    lamps = json.loads(lights.read_text()) if lights.exists() else {}
    for name in names:
        boat = FLEET[name]()
        boat.export(name, output)
        lamps[name] = boat.lamps
    lights.write_text(json.dumps(dict(sorted(lamps.items())), separators=(",", ":")) + "\n")
