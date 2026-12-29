"""The Webster Street Tube's Oakland entrance. Its ventilation building stands across the street, in webster_tube_fans.py.
The heights and the middle of the ramp are from the laser scan, and the walls and windows are from photos."""
import portals

PLACE = (-122.2732611, 37.7967247)
TURN = 149.6
RAMP = [(0, 0), (0, -12), (1.6, -36), (1.8, -60), (.6, -84), (.1, -100)]
OWN_GROUND = portals.cut(RAMP, 6.0)
SITE = portals.site(-6.8, 0, 6.8, 6.3, OWN_GROUND)


def draw(m, plain):
    portals.lid(m, plain)
    portals.ramp(m, RAMP, 5.5, 1.2, portals.STONE, portals.CAP, plain)
