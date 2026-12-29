"""Alcatraz's water tower of 1940: a round steel tank with a cone for a roof, 29 m up on six braced legs."""
import math

PLACE = (-122.423935, 37.827573)
SITE = [(-6, -6), (6, -6), (6, 6), (-6, 6)]

STEEL, SHADE, ROOF = "e6e4dc", "c6c5bd", "d2cfc4"
LEGS, LOW, HIGH = 6, 17.5, 26


def draw(m, plain):
    def at(k, t):
        a, r = 2 * math.pi * k / LEGS, 5.4 - 1.6 * t
        return r * math.cos(a), r * math.sin(a), -1 + (LOW + 1.5) * t
    for k in range(LEGS):
        m.rod(at(k, 0), at(k, 1), .32, STEEL, 3 if plain else 5)
        if plain:
            continue
        for t in (0, 1 / 3, 2 / 3):
            m.rod(at(k, t), at(k + 1, t + 1 / 3), .1, SHADE, 3)
            m.rod(at(k + 1, t), at(k, t + 1 / 3), .1, SHADE, 3)
            m.rod(at(k, t + 1 / 3), at(k + 1, t + 1 / 3), .17, STEEL, 3)
    m.taper(0, 0, .5, .5, -1, LOW, SHADE, 6)
    m.taper(0, 0, 1, 4.3, LOW - 1.6, LOW, SHADE, 12)
    m.taper(0, 0, 4.3, 4.3, LOW, HIGH, STEEL, 12 if plain else 18)
    m.taper(0, 0, 4.7, .3, HIGH, HIGH + 2.6, ROOF, 12 if plain else 18)
    if not plain:
        m.taper(0, 0, 4.8, 4.8, LOW + .1, LOW + .35, SHADE, 18)
