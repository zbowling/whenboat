"""Checks the rules in corners.py on small made-up streets. Usage: corners_test.py"""
import math
import numpy as np, shapely as sh
import corners, frame as f

SIGNAL, STOP = dict(highway="traffic_signals"), dict(highway="stop", direction="forward")


def street(*p, wide=10, kind="residential", way=0, name=""):
    return [np.array(q, "f8") for q in p], wide, kind, way, name


def road(ways):
    return sh.union_all([sh.LineString(w[0]).buffer(w[1] / 2) for w in ways])


def cross(name="First"):
    return [street((-100, 0), (-20, 0), (0, 0), (100, 0), name="Main", wide=14, kind="secondary"), street((0, -100), (0, -20), (0, 0), (0, 100), name=name)]


def only(ways, *controls, seen=()):
    found, walks = corners.find(ways, [(np.array(p, "f8"), t) for p, t in controls], [], seen)
    assert len(found) == 1, len(found)
    return found[0], walks


def clear(c, ways):
    for p in [q for q, *_ in c.signals()] + [q for q, _ in c.stops()]:
        assert not road(ways).contains(sh.Point(p)), p


def signals_stand_on_the_far_right():
    ways = cross()
    c, walks = only(ways, ((0, 0), SIGNAL))
    clear(c, ways)
    found = {tuple(np.round(d).astype(int)): p for p, d, _ in c.signals()}
    assert len(found) == 4 and len(walks) == 4
    # Going north, the far right corner is the one in the northeast.
    assert found[0, 1][0] > 5 and found[0, 1][1] > 7
    assert found[1, 0][0] > 5 and found[1, 0][1] < -7


def a_stop_stands_on_the_near_right():
    ways = cross()
    c, _ = only(ways, ((0, -20), STOP))
    clear(c, ways)
    (p, d), = c.stops()
    assert d[1] > .9 and 5 < p[0] < 8 and -15 < p[1] < -7
    (a, b), = c.lines([])
    assert min(a[0], b[0]) >= 0 and max(a[0], b[0]) <= 5


def a_stop_on_the_corner_is_for_the_smaller_street():
    for tags, count in ((dict(highway="stop"), 2), (dict(highway="stop", stop="all"), 4)):
        assert len(list(only(cross(), ((0, 0), tags))[0].stops())) == count


def streets_that_end_get_their_signal_too():
    ways = [street((-100, 0), (0, 0), (100, 0), name="Main"), street((0, -100), (0, 0), name="First")]
    c, _ = only(ways, ((0, 0), SIGNAL))
    clear(c, ways)
    assert len(list(c.signals())) == 3


def a_divided_street_is_one_corner():
    ways = [street((-100, -6), (0, -6), (100, -6), way=1, name="Main", wide=8), street((100, 6), (0, 6), (-100, 6), way=1, name="Main", wide=8),
            street((0, -100), (0, -6), (0, 6), (0, 100), name="First")]
    c, _ = only(ways, ((0, -6), SIGNAL), ((0, 6), SIGNAL))
    assert len(c.arms) == 4
    clear(c, ways)
    for a, b in c.lines([]):
        if abs(a[0] - b[0]) < 1:  # across Main
            assert abs(a[1] - b[1]) < 9, (a, b)


def a_photo_wins():
    at = [float(v) for v in f.degrees(0, 0)]
    c, _ = only(cross(), ((0, 0), SIGNAL), seen=[dict(at=at, control="stop", stops=[180])])
    assert not list(c.signals()) and len(list(c.stops())) == 1
    c, _ = only(cross(), ((0, -20), STOP), seen=[dict(at=at, stops=[0])])
    assert len(list(c.stops())) == 2


if __name__ == "__main__":
    for name, test in list(globals().items()):
        if callable(test) and getattr(test, "__module__", "") == "__main__" and name not in ("street", "road", "cross", "only", "clear"):
            test()
            print("ok", name)
