"""The Webster Street Tube's Alameda entrance: a flat beam over the mouth, with the ventilation building behind it.
The heights and the middle of the ramp are from the laser scan, and the walls and windows are from photos."""
import portals

PLACE = (-122.2782394, 37.7880703)
TURN = -19.5
RAMP = [(0, 0), (.1, -5), (.5, -13), (1.9, -29), (3.6, -45), (6.3, -60.5), (9.8, -76), (14.2, -91), (19, -106.5), (24.1, -119.5)]
OWN_GROUND = portals.cut(RAMP, 5.8)
SITE = portals.site(-10.8, 0, 13.2, 31.8, OWN_GROUND)


def draw(m, plain):
    portals.lid(m, plain)
    portals.fans(m, 1.2, 19.1, 0, plain)
    portals.ramp(m, RAMP, 5.3, 1.2, portals.STONE, portals.CAP, plain)
