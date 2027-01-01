"""Litho printing shop on Park Street: a low gray building of about 1960, set back behind its own parking. The front is at -y, the open lot at +x.

What people know it by:
1. a pale concrete band over the full front, cut by a slot at each pier;
2. four thin piers that stand higher than the roof, blue at the ends and yellow on both sides of the door;
3. orange fins on both sides of each end wing, with a taller plain gray wall between them;
4. dark shop glass set back under the band, and folding gates across the wings;
5. the Litho sign over the door;
6. a long blank gray wall along the open lot."""
from landmarks.kit import Wall

PLACE = (-122.238119, 37.769281)
TURN = 236.7
SITE = [(-13.1, -13.4), (13.1, -13.4), (13.1, 13.5), (-13, 13.5)]
MACHINES = [(7.5, -3.0, 2.9, 1.4, 4.2, 5.1), (0.2, -2.1, 2.1, 1.9, 4.2, 5.3), (-9.2, -3.0, 1.1, 1.4, 4.2, 5.1)]
OUTLINE = [(11.6, 12.0), (-11.5, 12.0), (-11.6, -10.4), (-8.3, -10.4), (-8.3, -12.0), (7.9, -12.0), (7.9, -10.4), (11.5, -10.4)]

GRAY, CONCRETE, PALE, ROOF, WALK = "a8a29a", "bdb7ae", "d5d2cb", "b5b5b5", "c2bcad"
ORANGE, BLUE, YELLOW = "d07e50", "3f88b3", "e0b750"
GLASS, BAR, SHADE, GATE, SIGN, INK = "19394e", "6d706f", "69645e", "aaa69d", "e2dfd8", "45434a"

WEST, EAST, BACK = -11.2, 11.55, 12.2  # from the neighbor on the left to the open lot
FRONT, SHOP, WING = -12.4, -11.2, -9.7  # the band's face, the glass wall and the wings' wall
FLOOR, SOFFIT, BAND, ROOFTOP = .45, 2.75, 3.8, 4.2
PIERS = ((-4.56, BLUE), (-1.12, YELLOW), (.73, YELLOW), (4.19, BLUE))
LEFT, RIGHT = -8.27, 7.85  # the inner fins


def slab(m, x0, x1, y0, y1, low, high, color, top=None):
    m.box((x0 + x1) / 2, (y0 + y1) / 2, x1 - x0, y1 - y0, low, high, color, top)


def litho(w, x, z, out):
    """LITHO in bars 15 cm thick and letters 50 cm high."""
    t, h = .15, .5
    shapes = ((.33, ((0, t, 0, h), (t, .33, 0, t))), (t, ((0, t, 0, h),)), (.43, ((0, .43, h - t, h), (.14, .29, 0, h - t))),
              (.45, ((0, t, 0, h), (.3, .45, 0, h), (t, .3, .175, .325))),
              (.45, ((0, t, 0, h), (.3, .45, 0, h), (t, .3, 0, t), (t, .3, h - t, h))))
    for wide, bars in shapes:
        for a, b, c, d in bars:
            w.flat(x + a, x + b, z + c, z + d, INK, out=out)
        x += wide + .12


def gate(m, a, b, y, low, high):
    """A folding gate: slanted bars both ways, cut off at its edges."""
    tall, half, step = high - low, .1, .82
    for way in (1, -1):
        s = a - tall
        while s < b:
            # A bar that climbs from s at the foot to s + tall at the top, seen from the front.
            u0, u1 = max(s, a + half), min(s + tall, b - half)
            if u1 - u0 > .3:
                p = [(u0 - half, u0 - s), (u0 + half, u0 - s), (u1 + half, u1 - s), (u1 - half, u1 - s)]
                if way < 0:
                    p = [(x, tall - z) for x, z in p][::-1]
                m.face([(x, y - (.16 if way > 0 else 0), low + z) for x, z in p], GATE)
            s += step


def draw(m, plain):
    # The body, its higher rear roof, and the walls that stand over the roof.
    m.prism([(WEST, WING), (LEFT, WING), (LEFT, SHOP), (RIGHT, SHOP), (RIGHT, WING), (11.2, WING), (11.2, BACK - .2), (WEST, BACK - .2)], -1, ROOFTOP, GRAY, ROOF)
    slab(m, -4, 11.35, 4.5, BACK - .4, ROOFTOP - .1, 4.6, GRAY, ROOF)
    slab(m, LEFT, RIGHT, SHOP, SHOP + .3, ROOFTOP - .1, 4.35, GRAY)
    for a, b in ((-11, LEFT), (RIGHT, 11.05)):
        slab(m, a, b, WING, WING + .3, ROOFTOP - .1, 5.05, GRAY)
    # The blank wall along the lot, lower at the rear. The rear and the left side are in no photo and stay plain.
    slab(m, EAST - .5, EAST, -12.25, 2, -1, 5.1, GRAY)
    slab(m, EAST - .5, EAST, 1.9, BACK, -1, 4.6, GRAY)
    slab(m, -11, 11, -12.7, WING + .3, -1, FLOOR, WALK)

    # The band in pieces between the piers, and the thinner canopies of the wings.
    slot = .38
    ends = [LEFT + .15, *(x + d for x, _ in PIERS for d in (-slot, slot)), RIGHT - .15]
    for a, b in zip(ends[::2], ends[1::2]):
        slab(m, a, b, FRONT, SHOP + .05, SOFFIT, BAND, CONCRETE)
    slab(m, -11, LEFT - .15, FRONT, WING + .1, 2.8, 3.1, CONCRETE)
    slab(m, RIGHT + .15, 11, FRONT, WING + .1, 2.8, 3.1, CONCRETE)

    # Orange fins through the canopies, and the thin piers.
    for x in (WEST + .15, LEFT, RIGHT):
        slab(m, x - .15, x + .15, -12.1, WING if x < LEFT else -9.2, -1, 5.25, ORANGE)
    m.panel((WEST, -12.1), (WEST + .3, -12.1), FLOOR - .3, 5.25, CONCRETE, .15)  # its end is pale
    slab(m, 10.9, 11.35, -12.1, -9.2, -1, 5.25, ORANGE)
    m.panel((10.9, -12.25), (EAST, -12.25), FLOOR - .3, 5.25, ORANGE, .3)
    for x, color in PIERS:
        slab(m, x - .22, x + .22, -12.05, SHOP + .1, -1, 4.8, PALE)
        m.panel((x - .17, -12.05), (x + .17, -12.05), FLOOR, 4.7, color, .16)

    # Shop glass between the piers, and the door in the middle.
    edges = [LEFT + .15, *(x + d for x, _ in PIERS for d in (-.22, .22)), RIGHT - .15]
    for k, (a, b) in enumerate(zip(edges[::2], edges[1::2])):
        w = Wall(m, (a, SHOP), (b, SHOP))
        w.flat(.05, w.long - .05, FLOOR + .1, SOFFIT, GLASS, out=.15)
        if plain:
            continue
        for x in ((.25, w.long - .25) if k == 2 else (w.long / 2,)):
            w.flat(x - .06, x + .06, FLOOR + .1, SOFFIT, BAR, out=.32)
    for a, b in ((WEST + .3, LEFT - .15), (RIGHT + .15, 11)):
        m.panel((a, WING), (b, WING), FLOOR, 2.8, SHADE, .15)
        if not plain:
            gate(m, a, b, -11, FLOOR, 2.3)

    # The sign over the door, a little wider than it is so that its letters hold.
    w = Wall(m, (-1.42, FRONT), (1.03, FRONT))
    w.block(0, w.long, SOFFIT, BAND + .02, .16, SIGN)
    if plain:
        w.flat(.15, 2.3, 3.05, 3.6, INK, out=.32)
    else:
        litho(w, .1, 3.18, .32)
        w.flat(.1, 2.35, 2.88, 3.03, INK, out=.32)
