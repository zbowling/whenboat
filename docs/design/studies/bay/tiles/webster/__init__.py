"""Webster Street shops in Alameda. Each shop is drawn from the sidewalk,
with x increasing to the right, y up and positive z out toward the street."""
import numpy as np
import shapely as sh
import frame as f
from . import block1, block2, block3, block4


# Building seed, centre in map metres, side (+1 east), model width, depth, height and drawing.
SHOPS = {
    42976: (6396.07, -13162.92, -1, 24.24, 29.83, 4.3, block1.west_24),
    40853: (6402.74, -13146.74, -1, 8.79, 19.07, 3.5, block1.west_41),
    65231: (6400.28, -13130.62, -1, 11.39, 23.89, 5.9, block1.west_57),
    58552: (6399.35, -13119.59, -1, 11.01, 26.96, 4.7, block1.west_68),
    10208: (6448.35, -13110.35, 1, 25.13, 21.45, 5.2, block1.east_78),
    36184: (6401.96, -13102.91, -1, 7.37, 23.04, 8.4, block1.west_84),
    16750: (6403.36, -13095.37, -1, 7.7, 20.3, 10.2, block1.west_92),
    34935: (6451.23, -13066.05, 1, 16.33, 31.0, 6.0, block2.east_123),
    62067: (6457.08, -13046.34, 1, 25.28, 35.48, 6.5, block2.east_143),
    46421: (6403.9, -13026.98, -1, 10.71, 25.33, 4.8, block2.west_160),
    26846: (6400.28, -13015.31, -1, 11.99, 31.88, 5.0, block2.west_172),
    22780: (6403.49, -12996.42, -1, 18.53, 24.18, 4.8, block2.west_191),
    99549: (6457.92, -12998.66, 1, 14.44, 33.46, 10.4, block2.east_190),
    65139: (6405.79, -12961.22, -1, 14.38, 23.87, 9.5, block3.west_226),
    1427: (6453.47, -12962.18, 1, 9.42, 22.23, 5.5, block3.east_227),
    92937: (6453.21, -12952.18, 1, 7.75, 21.65, 5.6, block3.east_237),
    93262: (6406.24, -12947.43, -1, 13.23, 23.88, 9.6, block3.west_240),
    58805: (6451.98, -12943.94, 1, 6.72, 18.33, 5.2, block3.east_245),
    1290: (6406.62, -12936.02, -1, 9.66, 23.96, 5.7, block3.west_251),
    12729: (6458.14, -12931.68, 1, 15.27, 30.57, 8.9, block3.east_257),
    56866: (6407.01, -12919.06, -1, 24.06, 25.73, 5.8, block3.west_268),
    71098: (6450.88, -12920.25, 1, 7.37, 15.27, 4.7, block3.east_269),
    71909: (6455.58, -12912.73, 1, 8.05, 24.22, 6.0, block3.east_276),
    80253: (6410.3, -12896.66, -1, 21.47, 19.24, 9.6, block3.west_291),
    15730: (6452.44, -12904.75, 1, 7.8, 17.47, 9.0, block3.east_284),
    89890: (6462.49, -12893.57, 1, 15.36, 34.8, 4.7, block3.east_296),
    80320: (6406.5, -12861.19, -1, 12.84, 28.4, 4.6, block4.west_326),
    84410: (6455.83, -12857.19, 1, 20.28, 21.64, 7.0, block4.east_332),
    88339: (6407.49, -12850.33, -1, 9.25, 27.06, 4.4, block4.west_337),
    90811: (6406.28, -12837.97, -1, 15.66, 30.2, 6.1, block4.west_349),
    34589: (6459.15, -12842.77, 1, 9.09, 27.11, 5.1, block4.east_346),
    56354: (6452.07, -12835.2, 1, 5.77, 12.37, 5.7, block4.east_354),
    13396: (6403.77, -12822.6, -1, 15.24, 36.35, 6.7, block4.west_365),
    15825: (6459.96, -12824.24, 1, 13.81, 26.94, 5.6, block4.east_365),
    34797: (6459.58, -12811.02, 1, 13.08, 26.24, 11.7, block4.east_378),
    27914: (6416.75, -12809.52, -1, 11.21, 12.76, 8.1, block4.west_378),
    66990: (6416.21, -12794.1, -1, 18.56, 14.48, 8.6, block4.west_394),
    44477: (6455.17, -12795.3, 1, 18.12, 16.69, 9.5, block4.east_394),
}


def draw(mesh, building):
    shop = SHOPS.get(building["seed"])
    if shop is None:
        return False
    x, y, side, width, depth, height, model = shop
    if np.linalg.norm(np.subtract(building["middle"], [x, y])) > 1:
        return False
    front = Front(mesh, building, side, width, depth)
    model(front, width, depth, height)
    return True


class Front:
    def __init__(self, mesh, building, side, width, depth):
        self.mesh = mesh
        self.foot = float(f.stand(*building["middle"], building["base"]))
        self.outline = building["outline"]
        self.roof = building["roof"] if "roof" in building else max(building["parts"], key=lambda p: p[0].area)[3]
        right = -side * np.array([.03166635, .9994985])
        out = np.array([right[1], -right[0]])
        points = np.asarray(self.outline.exterior.coords)
        across, away = points @ right, points @ out
        self.origin = right * across.min() + out * away.max()
        self.right = right * (np.ptp(across) - .08) / width
        self.out = out * np.ptp(away) / depth
        self.width = width
        self.depth = depth

    def level(self, y):
        return self.foot + y * f.TALL / f.SCALE

    def plan(self, x, z):
        return self.origin + np.outer(np.clip(x, 0, self.width) + .04, self.right) + np.outer(z, self.out)

    def poly(self, pts, color):
        x, y, z = np.asarray(pts).T
        points = np.column_stack((self.plan(x, z), self.level(y)))
        self.mesh.tri([points[[0, i, i + 1]] for i in range(1, len(points) - 1)], color.strip("#"))

    def panel(self, x0, x1, y0, y1, z, color):
        if min(abs(x1 - x0), abs(y1 - y0)) >= .05:
            self.poly([(x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z)], color)

    def join(self, p, q, color):
        self.poly(p[::-1], color)
        self.poly(q, color)
        for i in range(len(p)):
            self.poly([p[i-1], p[i], q[i], q[i-1]], color)

    def extrude(self, pts, z0, z1, color):
        self.join([(x, y, z0) for x, y in pts], [(x, y, z1) for x, y in pts], color)

    def box(self, x0, x1, y0, y1, z0, z1, color):
        x0, x1 = sorted((x0, x1))
        y0, y1 = sorted((y0, y1))
        z0, z1 = sorted((z0, z1))
        # Follow the footprint at rear wings and setbacks, including the roof.
        if z0 < -self.depth / 2:
            area = sh.Polygon(self.plan([x0, x1, x1, x0], [z0, z0, z1, z1])).intersection(self.outline)
            top = self.level(max(y1, y0 + .09))
            self.mesh.walls(area, self.level(y0), top, color.strip("#"))
            self.mesh.flat(area, top, self.roof if area.area > self.outline.area * .4 else color.strip("#"))
        elif z1 - z0 < .12:
            self.panel(x0, x1, y0, y1, z1, color)
        else:
            self.extrude([(x0, y0), (x1, y0), (x1, y1), (x0, y1)], z0, z1, color)

    def beam(self, a, b, thickness, color):
        d = np.subtract(b, a)
        length = np.linalg.norm(d)
        if length < 1e-6:
            return
        d = d / length
        u = np.cross(d, [0, 0, 1] if abs(d[2]) < .98 else [1, 0, 0])
        u *= max(.1, thickness) * .5 / np.linalg.norm(u)
        v = np.cross(d, u)
        corners = np.array([u+v, v-u, -u-v, u-v])
        self.join(a + corners, b + corners, color)

    def window(self, x0, x1, y0, y1, z, trim, glass, cols=1, rows=2):
        # Cut the panes out of the frame so rounding to the tile grid cannot put one over the other.
        for i in range(cols):
            a, b = np.linspace(x0, x1, cols + 1)[i:i+2]
            for j in range(rows):
                c, d = np.linspace(y0, y1, rows + 1)[j:j+2]
                self.panel(a + .05, b - .05, c + .05, d - .05, z + .12, glass)
        for x in np.linspace(x0, x1, cols + 1):
            self.panel(x - .05, x + .05, y0, y1, z + .12, trim)
        for y in np.linspace(y0, y1, rows + 1):
            self.panel(x0, x1, y - .05, y + .05, z + .12, trim)
