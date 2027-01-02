"""Sutro Tower of 1973, 298 m with its antennas: three legs in red and white that lean in to a waist and out again to the top. Its place and the
way it faces are from the laser scan."""
import math

PLACE = (-122.452818, 37.755231)
TURN = 180  # a leg stands to the west
SITE = [(27, -2), (27, 2), (-12, 25), (-15, 23), (-15, -23), (-12, -25)]

RED, WHITE, STEEL, HALL = "cf5f43", "f1efe9", "dcd8d0", "cfc9bd"
# How far the legs are from the middle at a height.
LEGS = [(0, 25.5), (150, 10.4), (232, 17.4)]
BEAMS = (56, 103, 150, 190, 232)
BANDS = 9
MASTS = (298, 292, 284)


def draw(m, plain):
    def at(k, z, more=0.):
        a = 2 * math.pi * (k % 3) / 3
        r = next(r0 + (r1 - r0) * (z - z0) / (z1 - z0) for (z0, r0), (z1, r1) in zip(LEGS, LEGS[1:]) if z <= z1) + more
        return r * math.cos(a), r * math.sin(a), z
    sides = 4 if plain else 6
    stops = sorted({232 * n / BANDS for n in range(BANDS + 1)} | {150})
    for k in range(3):
        for a, b in zip(stops, stops[1:]):
            m.rod(at(k, a) if a else (*at(k, 0)[:2], -2), at(k, b), 1.9, RED if int((a + b) / 2 * BANDS / 232) % 2 == 0 else WHITE, sides)
        x, y, _ = at(k, 232)
        for n, (low, high) in enumerate(zip((232, 232 + (MASTS[k] - 232) * .4, 232 + (MASTS[k] - 232) * .75), (232 + (MASTS[k] - 232) * .4, 232 + (MASTS[k] - 232) * .75, MASTS[k]))):
            m.rod((x, y, low), (x, y, high), (1.5, 1.1, .7)[n], (WHITE, RED, WHITE)[n], 4)
        for z in BEAMS:
            # The top three floors carry the antennas on wide trusses.
            wide = 1.5 if z >= 150 else 1.1
            m.rod(at(k, z), at(k + 1, z), wide, WHITE if z != 190 else RED, 4)
            if z >= 150 and not plain:
                m.rod(at(k, z - 6), at(k + 1, z - 6), .7, STEEL, 3)
        if plain:
            continue
        for low, high in zip((0, *BEAMS), BEAMS):
            m.rod(at(k, low), at(k + 1, high), .35, STEEL, 3)
            m.rod(at(k + 1, low), at(k, high), .35, STEEL, 3)
    m.box(-3, 0, 17, 24, -2, 9, HALL)
