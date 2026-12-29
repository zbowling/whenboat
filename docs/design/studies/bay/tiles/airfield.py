"""Alameda Point's closed airfield: its pavement and ponds, traced from the aerial photo with straight edges.

Corners are in thousandths of the table's metres, east and north. The pavement is worn and has no markings left to draw."""
import numpy as np, shapely as sh
import frame as f, ground

RUNWAY, APRON, EARTH, POND = "d0cbbf", "c4c0b5", "d3c6a3", "93b7ba"


def at(*pixels):
    """Places on the photo of 1500 by 1216 pixels that covers 30 to 125 east and 295 to 372 south."""
    x, y = np.array(pixels, "f8").T
    return np.column_stack([.03 + x / 1500 * .095, -.295 - y / 1216 * .077]) * f.SCALE


def strip(width, *pixels):
    return sh.LineString(at(*pixels)).buffer(width / 1500 * .095 * f.SCALE / 2, cap_style="flat", join_style="round", quad_segs=4)


def area(*pixels):
    return sh.Polygon(at(*pixels))


# Runways first: what comes earlier lies on top.
PARTS = [
    (EARTH, area((776, 500), (852, 500), (854, 588), (774, 588))),
    (ground.GRASS, area((912, 512), (962, 558), (926, 558), (910, 540))),
    (RUNWAY, area((262, 168), (1180, 151), (1238, 168), (1266, 198), (1262, 226), (262, 214))),
    (RUNWAY, area((455, 212), (522, 212), (880, 768), (905, 802), (848, 842))),
    (RUNWAY, area((487, 600), (1040, 598), (1040, 656), (487, 652))),
    (APRON, area((730, 212), (798, 212), (798, 604), (730, 604))),
    (APRON, area((560, 214), (636, 212), (732, 318), (732, 404), (706, 404))),
    (APRON, area((706, 398), (740, 398), (740, 440), (560, 606), (489, 606), (489, 584))),
    (APRON, area((795, 316), (905, 224), (990, 224), (990, 250), (822, 396), (795, 396))),
    (APRON, area((988, 224), (1084, 224), (1084, 690), (1040, 684), (780, 672), (780, 395), (905, 395), (905, 352), (988, 262))),
    (APRON, strip(17, (272, 205), (272, 238), (282, 254), (300, 263), (500, 263))),
    (APRON, strip(30, (1040, 668), (1000, 706), (950, 742), (850, 806))),
    (APRON, strip(24, (862, 822), (900, 880))),
    (APRON, strip(17, (548, 0), (650, 172))),
    (APRON, area((1083, 684), (1125, 684), (1112, 892), (1078, 892))),
    (POND, area((246, 446), (274, 438), (304, 446), (330, 482), (312, 498), (282, 504), (246, 500))),
    (POND, area((924, 798), (962, 768), (980, 780), (956, 826), (934, 834))),
    (POND, area((994, 820), (1020, 814), (1044, 824), (1036, 846), (1004, 848))),
]
# All of the field: its dry grass lies between the rest.
FIELD = area((-60, -120), (700, -120), (1000, 0), (1262, 150), (1266, 226), (1084, 226), (1084, 690), (1105, 700), (1105, 940), (-60, 940))
PAVED = sh.union_all([q for color, q in PARTS if color in (RUNWAY, APRON)])
