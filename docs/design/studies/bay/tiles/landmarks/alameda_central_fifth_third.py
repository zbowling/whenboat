"""Fifth Third Bank on Central Avenue: a two-storey olive corner block. The front is at -y, the parking lot at +x.

What it is known by:
1. the round corner between the two fronts
2. the parapet over it, rising in two curved tiers with dark edges
3. large dark-framed window groups upstairs
4. tall dark shopfronts between tan piers, under a dark belt
5. the blue FIFTH THIRD sign on the curve, beside a square mark
"""
import math

PLACE = (-122.242257, 37.763729)
TURN = 146.4
SITE = [(8.5, 12), (8.5, -9), (6.9, -12.9), (-7.9, -14), (-7.9, 12.1)]
MACHINES = [(2.8, 5.1, 1.8, 1.4, 9.1, 10.3), (3.9, -2.7, 1.0, 1.2, 11.7, 13.5), (2.5, -7.5, 3.7, 3.3, 11.7, 13.7)]
OUTLINE = [(7.0, 10.5), (7.0, -8.7), (5.9, -11.5), (-6.4, -12.4), (-6.4, 10.6)]
MACHINES: list = [(2.9, 5, 1.8, 1.4, 9.1, 10.3)]  # the others are the tiers themselves

WALL, PIER, TRIM, DARK, ROOF = "a19b69", "ab9d7c", "b5a77c", "4a4543", "eadfdf"
SHOP, PANE, IVY, CANVAS = "19394e", "19455e", "5f7a4b", "a39a88"
BLUE, MARK, RIM, GREEN, STEEL = "33459a", "31559a", "dfeee6", "5fd873", "8d9192"

# Half a metre right of the scan, which overlaps the neighbor's place on the map.
W, E, N = -6.5, 7, 10.2
R, CX, CY = 3.7, 3.3, -7.89  # the round corner
SLOPE = .08  # the street's slant
ARC = R * math.pi / 2
S0, S1 = W - CX, ARC + N - CY  # both fronts are one line: s is 0 where the curve begins, ARC where it ends
BELT, TOP = 4.3, 9.2


def line(plain):
    """The line of the two fronts: (s, x, y, normal x, normal y)."""
    n = 4 if plain else 8
    out = [(S0, W, CY - R + SLOPE * S0, 0, -1)]
    for k in range(n + 1):
        t = -math.pi / 2 + math.pi / 2 * k / n
        out.append((ARC * k / n, CX + R * math.cos(t), CY + R * math.sin(t), math.cos(t), math.sin(t)))
    return out + [(S1, E, N, 1, 0)]


def spot(path, s, out):
    for a, b in zip(path, path[1:]):
        if s <= b[0] or b is path[-1]:
            t = (s - a[0]) / (b[0] - a[0])
            x, y, u, v = (a[i] + (b[i] - a[i]) * t for i in range(1, 5))
            return x + u * out, y + v * out


def cuts(path, s0, s1):
    return [s0] + [p[0] for p in path if s0 + .01 < p[0] < s1 - .01] + [s1]


def flat(m, path, s0, s1, z0, z1, color, out):
    """Paint on the fronts, bent with them."""
    c = cuts(path, s0, s1)
    for a, b in zip(c, c[1:]):
        p, q = spot(path, a, out), spot(path, b, out)
        m.face([(*p, z0), (*q, z0), (*q, z1), (*p, z1)], color)


def block(m, path, s0, s1, z0, z1, color, out, back, top=None):
    """A bar along the fronts, from `back` to `out`."""
    c = cuts(path, s0, s1)
    for a, b in zip(c, c[1:]):
        p, q, r, t = spot(path, a, out), spot(path, b, out), spot(path, b, back), spot(path, a, back)
        m.face([(*p, z0), (*q, z0), (*q, z1), (*p, z1)], color)
        m.face([(*p, z1), (*q, z1), (*r, z1), (*t, z1)], top or color)
        m.face([(*t, z0), (*r, z0), (*q, z0), (*p, z0)], color)
        m.face([(*r, z0), (*t, z0), (*t, z1), (*r, z1)], color)
    for s, way in ((s0, 1), (s1, -1)):
        p, q = spot(path, s, max(back, 0) if out > 0 and s in (S0, S1) else back), spot(path, s, out)  # not over the wall's own end
        m.face([(*p, z0), (*q, z0), (*q, z1), (*p, z1)][::way], color)


def area(path, s0, s1, out, inner=()):
    return [spot(path, s, out) for s in cuts(path, s0, s1)] + list(inner)


def group(m, path, s0, s1, n, plain):
    """A group of tall windows upstairs, with small lights at the top of each."""
    low, high = 5.65, 8.05
    flat(m, path, s0, s1, low, high, DARK, .15)
    if plain:
        return
    wide = (s1 - s0 - .15) / n
    for k in range(n):
        a = s0 + .15 + k * wide
        flat(m, path, a, a + wide - .15, low + .15, 7.3, PANE, .3)
        flat(m, path, a, a + wide - .15, 7.4, high - .15, PANE, .3)


def front(m, path, edges, plain, stripe=True, low=.45):
    """A shopfront set back between piers, its panes divided at `edges`, with a row of lights over them."""
    flat(m, path, edges[0], edges[-1], low, BELT, DARK, -.35)
    if plain:
        return
    for a, b in zip(edges, edges[1:]):
        flat(m, path, a + .1, b - .1, low + .12, 3.25, SHOP, -.2)
        flat(m, path, a + .1, b - .1, 3.55, 4.08, PANE, -.2)
        if stripe:
            flat(m, path, a + .1, b - .1, .85, 1.15, MARK, -.05)


def awning(m, path, s0, s1, low, high):
    a, b = spot(path, s0, .95), spot(path, s1, .95)
    c, d = spot(path, s1, .02), spot(path, s0, .02)
    top = [(*a, low), (*b, low), (*c, high), (*d, high)]
    m.face(top, CANVAS)
    m.face(top[::-1], CANVAS)
    for p, q, way in ((a, d, 1), (b, c, -1)):
        side = [(*q, low), (*p, low), (*q, high)]
        m.face(side[::way], CANVAS)
        m.face(side[::-way], CANVAS)


# Letters from bars 15 cm thick: (left, right, low, high) in metres, and how wide each is.
T = .15
LETTERS = {
    "F": (.4, [(0, T, 0, .66), (T, .4, .51, .66), (T, .34, .22, .37)]),
    "I": (.15, [(0, T, 0, .66)]),
    "T": (.45, [(0, .45, .51, .66), (.15, .3, 0, .51)]),
    "H": (.46, [(0, T, 0, .66), (.31, .46, 0, .66), (T, .31, .255, .405)]),
    "R": (.47, [(0, T, 0, .66), (T, .47, .51, .66), (.32, .47, .36, .51), (T, .47, .21, .36), (.27, .42, 0, .21)]),
    "D": (.47, [(0, T, 0, .66), (T, .39, .51, .66), (T, .39, 0, .15), (.32, .47, .1, .56)]),
}


def sign(m, path, plain):
    low, s = 4.76, -.25
    if plain:
        flat(m, path, s, s + .85, low - .05, low + .75, MARK, .2)
        flat(m, path, s + 1.1, 6.1, low + .1, low + .6, BLUE, .2)
        return
    flat(m, path, s, s + .9, low - .1, low + .76, RIM, .15)
    flat(m, path, s + .12, s + .78, low + .02, low + .64, MARK, .3)
    slash = [(s + .26, low + .12), (s + .44, low + .12), (s + .64, low + .54), (s + .46, low + .54)]
    m.face([(*spot(path, a, .45), z) for a, z in slash], RIM)  # the figures beside it are too small to draw
    s += 1.1
    for c in "FIFTH THIRD":
        if c == " ":
            s += .2
            continue
        wide, bars = LETTERS[c]
        for a, b, z0, z1 in bars:
            flat(m, path, s + a, s + b, low + z0, low + z1, BLUE, .2)
        s += wide + .16


def draw(m, plain):
    path = line(plain)
    # The ground floor is set back behind its piers; the floor above stands on them.
    m.prism(area(path, S0, S1, -.5, [(W, N)]), -1, BELT, WALL, ROOF)
    m.prism(area(path, S0, S1, 0, [(W, N)]), BELT, TOP - .1, WALL, ROOF)

    # The low parapet, then the two tiers over the corner.
    block(m, path, S0, S1, TOP - .28, TOP, DARK, .2, -.3)
    for a, b in ((S0, -5.6), (14.6, S1)):
        block(m, path, a, b, TOP - .1, 9.72, WALL, -.7, -1)
        block(m, path, a, b, 9.72, 9.9, DARK, -.55, -1.1)
    for s0, s1, back, low, high in ((-5.68, 14.7, -.5, TOP - .1, 10.5), (-4.1, 13.14, -.9, 10.2, 11.8)):
        (x, _), (_, y) = spot(path, s0, back), spot(path, s1, back)
        m.prism(area(path, s0, s1, back, [(x, y)]), low, high - .1, WALL, ROOF)
        block(m, path, s0 - .1, s1 + .1, high - .22, high, DARK, back + .2, back - .25)

    # The stair's head at the back, from the scan.
    x0, x1, y0, y1 = W, -4.6, 4.4, 9.8
    foot = [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]
    head = [(*p, z) for p, z in zip(foot, (11.3, 11.3, 10, 10))]
    m.loft([(*p, TOP - .2) for p in foot], head, WALL)
    m.face(head, ROOF)

    # Upstairs.
    for s0, s1, n in ((-7.75, -4.26, 3), (-3.55, -.18, 3), (1.35, 4.87, 3), (6.45, 11.85, 4), (12.63, 18.05, 4), (18.93, 22.35, 3)):
        group(m, path, s0, s1, n, plain)
    sign(m, path, plain)

    # The belt, the piers and the shopfronts.
    block(m, path, S0, S1, 4.15, 4.48, DARK, .2, -.5)
    piers = ((-8.57, -7.78), (-4.27, -3.59), (-.18, .54), (5.35, 6.41), (11.94, 12.62), (18.19, 19.1), (22.6, S1))
    for a, b in piers:
        block(m, path, a, b, -1, 4.15, PIER, 0, -.5)
    front(m, path, [-7.78, -5.82, -4.27], plain, False)
    front(m, path, [-3.59, -1.82, -.18], plain, False)
    front(m, path, [6.41, 8.11, 9.89, 11.94], plain)
    front(m, path, [12.62, 14.22, 16.12, 18.19], plain)
    front(m, path, [19.1, 20.6, 22.6], plain, False)
    for a, b in ((-7.78, -4.27), (-3.59, -.18), (.54, 1.6), (4.25, 5.35), (6.41, 11.94), (12.62, 18.19), (19.1, 22.6)):
        block(m, path, a, b, -1, .45, PIER, -.02, -.5)
    flat(m, path, S0, -8.57, 0, BELT, DARK, -.35)
    flat(m, path, .54, 5.35, 0, BELT, DARK, -.35)
    if plain:
        return

    # The stairs' door, the bank's entrance on the curve, and the cash machine.
    flat(m, path, S0 + .3, -8.75, .15, 2.15, SHOP, -.2)
    flat(m, path, S0 + .3, -8.75, 3.4, 4.08, PANE, -.2)
    for a, b in ((.66, 1.68), (1.84, 4.02), (4.18, 5.23)):
        flat(m, path, a, b, 3.55, 4.08, PANE, -.2)
    for a, b in ((.66, 1.6), (4.25, 5.23)):
        flat(m, path, a, b, .6, 3.25, SHOP, -.2)
        flat(m, path, a, b, .85, 1.15, MARK, -.05)
    flat(m, path, 1.84, 4.02, 2.6, 3.25, SHOP, -.2)
    for a, b in ((1.84, 2.85), (3.01, 4.02)):
        flat(m, path, a, b, .2, 2.42, SHOP, -.2)
    flat(m, path, -1.72, -.28, .85, 1.15, MARK, -.05)
    flat(m, path, -3.45, -2.2, .5, 2.2, GREEN, -.05)
    flat(m, path, -3.45, -2.36, .5, 2.04, MARK, .1)
    flat(m, path, -3.2, -2.6, .95, 1.5, STEEL, .25)
    awning(m, path, S0 + .05, -8.45, 2.25, 3.15)
    awning(m, path, -3.72, -1.85, 2.63, 3.58)

    block(m, path, .2, 6, 8.33, 8.5, TRIM, .2, -.05)  # the curved moulding over the corner window
    block(m, path, 12.13, 12.33, 4.48, 8.92, TRIM, .17, -.05)  # a downpipe
    for a, b, high in ((5.5, 6.3, 2.5), (11.98, 12.58, 4), (18.25, 19.04, 4), (22.75, 23.8, 4)):  # ivy on the piers
        flat(m, path, a, b, -.5, high, IVY, .16)
