"""The Posey Tube's Oakland entrance, on Harrison Street, a twin of the one in Alameda with a shorter ramp.
The heights and the middle of the ramp are from the laser scan, and the walls and windows are from photos."""
import portals

PLACE = (-122.2717379, 37.7963029)
TURN = 153.4
RAMP = [(0, 0), (0, -61)]
OWN_GROUND = portals.cut(RAMP, 6.1)
SITE = portals.site(-12, -.2, 12, 20.6, OWN_GROUND)


def draw(m, plain):
    portals.posey(m, plain)
    portals.ramp(m, RAMP, 5.6, 2, portals.TAN, portals.TRIM, plain, True)
