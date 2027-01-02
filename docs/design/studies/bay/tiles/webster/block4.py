"""Webster Street, block 4 north of Central Avenue. Names give the side and distance in metres."""
from math import cos, pi, sin


def west_326(front, W, D, H):
    stucco = 'D6B679'
    edge = 'E9CA90'
    shadow = '917344'
    green = '304D3C'
    sage = '536B50'
    dark = '173B34'
    glass = '203E50'
    stone = 'B79B79'
    front.box(0, W, 0, H - 0.12, -D, -0.32, stucco)
    front.box(0, W, H - 0.12, H, -D, 0.045, green)
    front.box(0, W, H - 0.24, H - 0.12, -0.33, 0.08, shadow)
    front.box(0, W, H - 0.17, H - 0.095, 0.08, 0.14, edge)
    front.box(0, W, 3.24, H - 0.24, -0.32, 0, stucco)
    for a, b in [(0, 0.43), (6.27, 6.71), (9.89, 10.19), (12.39, W)]:
        front.box(a, b, 0, 3.24, -0.32, 0, stucco)
        front.box(a, b, 0, 0.18, 0, 0.055, stone)
    front.box(0.43, 6.27, 0, 0.63, -0.32, 0.015, stone)
    front.box(0.39, 6.31, 0.61, 0.72, -0.32, 0.105, edge)
    for i in range(9):
        a = 0.43 + i * 0.648
        front.panel(a + 0.018, a + 0.622, 0.08, 0.55, 0.021, ['AE9379', 'BDA384', 'AC9276'][i % 3])
    for a, b in [(0.43, 3.27), (3.32, 6.27)]:
        front.window(a, b, 0.72, 2.89, -0.13, green, '24464B', 3, 1)
        front.window(a, b, 2.89, 3.24, -0.14, green, '385865', 3, 1)
        for j in range(3):
            x = a + (b - a) * j / 3 + 0.11
            front.panel(x, x + 0.58, 1.14, 1.22, -0.033, '82946A')
            front.panel(x, x + 0.46, 1.23, 1.48, -0.032, '526D55')
        for j in range(3):
            x = a + (b - a) * (j + 0.5) / 3
            front.panel(x - 0.405, x + 0.405, 0.81, 1.02, -0.035, '33535B')
        front.box(a, b, 2.78, 2.86, -0.04, 0.045, dark)
    front.box(3.27, 3.32, 0.72, 3.24, -0.32, 0.035, green)
    front.box(10.19, 12.39, 0, 3.24, -0.32, 0, stucco)
    front.box(10.62, 11.96, 1.01, 2.94, 0, 0.045, shadow)
    front.window(10.72, 11.86, 1.15, 2.84, 0.05, green, glass, 2, 2)
    front.box(10.53, 12.05, 0.98, 1.09, 0.045, 0.19, stone)
    front.box(10.61, 11.97, 1.09, 1.15, 0.045, 0.15, edge)
    cx = 8.3
    r = 1.59
    front.box(6.71, 9.89, 0, 0.095, -0.32, 0.14, stone)
    front.box(6.71, 9.89, 2.17, 3.24, -0.32, -0.24, shadow)
    for a, b in [(6.71, 7.32), (7.32, 8.3), (8.3, 9.28), (9.28, 9.89)]:
        z = -0.225 if b - a > 0.8 else -0.145
        front.window(a, b, 0.105, 2.17, z, green, glass, 1, 1)
        front.box(a + 0.045, b - 0.045, 0.13, 0.33, z + 0.09, z + 0.115, dark)
        if b - a > 0.8:
            x = b - 0.13 if b <= cx else a + 0.13
            front.box(x - 0.023, x + 0.023, 0.87, 1.22, z + 0.095, z + 0.16, 'D6B678')
    front.box(6.68, 9.92, 2.12, 2.23, -0.24, 0.035, dark)
    for i in range(16):
        t = pi * i / 16
        u = pi * (i + 1) / 16
        a = cx - r * cos(t)
        b = cx - r * cos(u)
        h = 2.23 + 0.59 * sin(t)
        k = 2.23 + 0.59 * sin(u)
        front.poly([(a, 2.22, -0.125), (b, 2.22, -0.125), (b, k, -0.125), (a, h, -0.125)], '315363')
        front.poly([(a, h, 0), (b, k, 0), (b, 3.24, 0), (a, 3.24, 0)], stucco)
        front.beam((a, h, 0.025), (b, k, 0.025), 0.085, dark)
        if i in [4, 8, 12]:
            front.beam((a, 2.23, -0.045), (a, h, -0.045), 0.045, green)
    for a, b in [(0.12, 3.24), (3.35, 6.44), (10.05, 12.58)]:
        front.poly([(a, 3.48, 0.015), (b, 3.48, 0.015), (b, 2.99, 0.87), (a, 2.99, 0.87)], sage)
        for x in [a, b]:
            front.poly([(x, 3.48, 0.015), (x, 2.99, 0.87), (x, 2.99, 0.015)], green)
        front.box(a, b, 2.81, 2.99, 0.79, 0.88, green)
        front.box(a, b, 2.8, 2.84, 0.88, 0.91, '829075')
        front.box(a + 0.53, b - 0.53, 2.82, 2.98, 0.91, 0.94, 'A6A58A')
        for j in range(1, 5):
            x = a + (b - a) * j / 5
            front.beam((x, 3.49, 0.02), (x, 3, 0.88), 0.021, '647D65')
    for i in range(16):
        t = pi * i / 16
        u = pi * (i + 1) / 16
        a = cx - 1.94 * cos(t)
        b = cx - 1.94 * cos(u)
        h = 2.76 + 0.61 * sin(t)
        k = 2.76 + 0.61 * sin(u)
        front.extrude([(a, h), (b, k), (b, k + 0.48), (a, h + 0.48)], 0.035, 0.79, green)
        front.extrude([(a, h + 0.065), (b, k + 0.065), (b, k + 0.41), (a, h + 0.41)], 0.79, 0.815, '415B46')
        front.beam((a, h + 0.48, 0.825), (b, k + 0.48, 0.825), 0.065, '71836A')
        front.beam((a, h, 0.81), (b, k, 0.81), 0.065, dark)
    for x in [6.53, 10.07]:
        front.box(x - 0.07, x + 0.07, 0.16, 0.62, 0.005, 0.05, shadow)


def east_332(front, W, D, H):
    white = 'F4EDDB'
    ivory = 'FFF8E9'
    green = '567C61'
    lightgreen = '719379'
    black = '242E30'
    frame = '18272B'
    glass = '192D36'
    shade = '435356'
    sill = 'BAA782'
    front.box(0, W, 0, 6.58, -D, -0.68, white)
    front.box(0, W, 4.45, 6.58, -0.68, 0, white)
    front.box(0, W, 6.58, 6.83, -D, 0.08, '777F72')
    front.box(0, W, 6.83, H, -D, -0.32, 'B4B6AA')
    front.box(0.95, W - 0.95, 6.83, H, -0.32, 0.02, 'DAD9C9')
    for x in [0, W - 0.95]:
        front.box(x, x + 0.95, 6.83, H, -0.32, 0.17, green)
    front.box(0, W, 6.43, 6.59, 0, 0.18, 'AFB3A0')
    front.box(0, W, 6.52, 6.78, 0.18, 0.27, '5C685C')
    front.box(0, W, 6.37, 6.5, 0.18, 0.25, '737D6B')
    front.box(0, W, 4.37, 4.55, 0, 0.23, black)
    front.box(0.1, W - 0.1, 4.55, 4.64, 0, 0.13, 'C8C5B2')
    for x in [0, W - 0.82]:
        front.box(x, x + 0.82, 0, 6.56, -0.68, 0.14, green)
        front.box(x + 0.09, x + 0.73, 0.28, 6.38, 0.14, 0.19, lightgreen)
        front.box(x, x + 0.82, 0, 0.64, 0.19, 0.25, '385844')
        front.box(x, x + 0.82, 6.25, 6.47, 0.19, 0.24, '42664F')
    for a, b in [(0.82, 4.52), (5.62, 9.85), (12.06, 16.67), (17.81, 19.46)]:
        front.box(a, b, 0, 4.43, -0.68, -0.12, black)
        front.box(a, b, 0, 0.66, -0.12, 0.12, black)
        front.box(a, b, 0.66, 0.76, -0.12, 0.17, shade)
        n = 3 if a == 0.82 else 2 if b - a > 3 else 1
        for i in range(n):
            l = a + (b - a) * i / n
            r = a + (b - a) * (i + 1) / n
            front.panel(l + 0.045, r - 0.045, 0.78, 3.61, -0.105, glass if i % 2 == 0 else '2C4956')
            front.panel(l + 0.045, r - 0.045, 3.7, 4.35, -0.105, '655F6C' if a == 5.62 else '675F50')
            front.box(l, l + 0.075, 0.73, 4.42, -0.11, 0.055, frame)
            front.box(l + 0.075, l + 0.098, 0.81, 3.59, -0.1, -0.02, '536267')
            front.poly([(l + 0.12, 3.48, -0.094), (r - 0.1, 3.48, -0.094), (r - 0.1, 3.28, -0.094), (l + 0.12, 2.58, -0.094)], '263A40')
        front.box(b - 0.075, b, 0.72, 4.42, -0.11, 0.055, frame)
        front.box(a, b, 3.57, 3.71, -0.11, 0.09, frame)
        front.box(a, b, 4.29, 4.42, -0.11, 0.08, frame)
        front.box(a, b, 0.72, 0.79, 0.06, 0.13, '6F756A')
    for a, b in [(4.52, 5.62), (16.67, 17.81)]:
        front.box(a, b, 0, 4.48, -0.68, 0.115, white)
        front.box(a, b, 0, 0.68, 0.115, 0.19, black)
        front.box(a, b, 0.68, 0.76, 0.115, 0.2, shade)
        front.box(a, a + 0.065, 0.76, 4.35, 0.115, 0.15, ivory)
        front.box(b - 0.075, b, 0.76, 4.35, 0.115, 0.15, 'D6D2BF')
    for a, b in [(8.72, 9.85), (12.06, 13.13)]:
        front.box(a, b, 0, 4.45, -0.12, 0.145, black)
        front.box(a, b, 0, 0.66, 0.145, 0.19, frame)
        front.box(a, a + 0.07, 0.68, 4.35, 0.145, 0.17, shade)
    front.box(9.85, 12.06, 2.87, 4.43, -0.68, -0.13, black)
    front.window(9.91, 12, 2.94, 4.33, -0.12, frame, '545875', 2, 2)
    front.box(9.85, 12.06, 2.82, 2.95, -0.68, 0.14, frame)
    for a, b in [(9.85, 10.07), (11.84, 12.06)]:
        front.box(a, b, 0, 2.86, -0.68, 0.11, black)
        front.box(a, b, 0, 0.19, 0.11, 0.15, shade)
    front.panel(10.07, 11.84, 0, 2.82, -0.675, frame)
    for x in [10.12, 10.965]:
        front.window(x, x + 0.81, 0.22, 2.69, -0.66, '354247', '294253', 1, 1)
        front.box(x, x + 0.81, 0.18, 0.35, -0.56, -0.5, black)
        front.box(x + 0.69, x + 0.74, 1.03, 1.52, -0.55, -0.45, 'DCB97D')
    front.box(10.07, 11.84, 0, 0.09, -0.67, 0.21, sill)
    front.box(10.13, 11.78, 0.09, 0.16, -0.67, 0.04, 'DDC9A2')
    front.box(10.39, 11.54, 2.39, 2.68, -0.54, -0.44, '754467')
    front.panel(10.47, 11.46, 2.45, 2.61, -0.435, 'D67693')
    for x in [6.51, 16.85]:
        front.box(x - 0.18, x + 0.18, 4.92, 6.12, 0.02, 0.21, green)
        front.box(x - 0.61, x - 0.18, 5.32, 5.72, 0.02, 0.21, green)
        front.box(x + 0.18, x + 0.61, 5.32, 5.72, 0.02, 0.21, green)
        front.box(x - 0.18, x + 0.18, 6.12, 6.16, 0.02, 0.22, lightgreen)
    front.box(8.68, 13.36, 5.02, 5.99, 0.008, 0.035, 'EEE8D8')
    front.panel(8.72, 13.32, 5.06, 5.95, 0.037, white)
    front.box(18.53, 19.35, 0.77, 1.04, 0.15, 0.33, green)
    front.box(18.61, 19.27, 1.04, 2.04, 0.15, 0.28, 'D4C7A6')
    for i in range(8):
        a = pi * i / 8
        b = pi * (i + 1) / 8
        front.extrude([(18.94, 2.04), (18.94 + 0.33 * cos(a), 2.04 + 0.33 * sin(a)), (18.94 + 0.33 * cos(b), 2.04 + 0.33 * sin(b))], 0.15, 0.28, 'D4C7A6')


def west_337(front, W, D, H):
    wall = 'C5B8A3'
    ivory = 'F2E6C9'
    trim = 'D9CFB9'
    roof = '414349'
    glass = '213D50'
    reveal = '675F55'
    base = '978E80'
    front.box(0, W, 0, H - 0.31, -D, -0.48, wall)
    front.box(0.54, W - 0.54, H - 0.31, H, -D, -0.47, roof)
    front.box(0, W, 2.47, H - 0.31, -0.48, -0.455, wall)
    front.box(0, W, 0, 0.12, -0.48, 0.08, base)
    for a, b in [(0, 0.22), (1.06, 1.19), (2.89, 3.03), (7.06, 7.21), (8.43, 8.57), (9.05, W)]:
        front.box(a, b, 0.12, 2.47, -0.48, 0.015, trim)
        front.box(a, b, 0.12, 0.28, 0.015, 0.065, base)
    for a, b in [(0.22, 1.06), (8.57, 9.05)]:
        front.box(a, b, 0.12, 1.86, -0.48, -0.07, 'ABA396')
        front.panel(a + 0.045, b - 0.045, 0.23, 1.79, -0.06, 'BFB5A5')
    front.box(3.03, 7.06, 0.12, 0.86, -0.48, 0.01, base)
    front.box(3.03, 7.06, 0.22, 0.78, 0.01, 0.035, 'ADA292')
    front.box(2.97, 7.13, 0.82, 0.93, -0.15, 0.145, ivory)
    for a, b in [(3.03, 4.37), (4.37, 5.71), (5.71, 7.06)]:
        front.window(a, b, 0.93, 1.91, -0.145, trim, glass, 1, 1)
        front.panel(a + 0.085, b - 0.085, 1.66, 1.825, -0.049, '304D5A')
    for a, b in [(1.19, 2.89), (7.21, 8.43)]:
        front.box(a, b, 0.12, 0.18, -0.48, 0.12, 'C0AD8D')
        front.box(a, b, 1.89, 2.47, -0.48, -0.22, reveal)
        if a > 7:
            front.window(a + 0.08, b - 0.08, 0.22, 1.86, -0.235, '888176', '35444A', 2, 3)
        for x in [a, b - 0.055]:
            front.box(x, x + 0.055, 0.18, 1.91, -0.47, 0, reveal)
        if a < 2:
            front.window(a + 0.055, a + 0.63, 0.18, 1.91, -0.31, '695543', glass, 1, 1)
            a = a + 0.63
        front.window(a, b - 0.055, 0.18, 1.91, -0.39, '584E43', '192F40', 1, 1)
        front.box(a + 0.065, b - 0.12, 0.22, 0.43, -0.295, -0.27, '62554A')
        front.box(b - 0.22, b - 0.185, 0.89, 1.18, -0.29, -0.215, 'E8C389')
        front.box(a, b - 0.055, 1.81, 1.87, -0.295, -0.26, 'B6A68A')
    front.box(0, W, 1.88, 1.99, -0.22, 0.085, ivory)
    for a, b in [(0.22, 1.19), (1.19, 3.03), (3.03, 5.03), (5.03, 7.21), (7.21, 8.57), (8.57, 9.05)]:
        front.panel(a, b, 1.99, 2.48, -0.085, '716F64')
        x = (a + b) / 2
        front.beam((a, 2.445, 0.018), (x, 2.005, 0.018), 0.065, trim)
        front.beam((x, 2.005, 0.018), (b, 2.445, 0.018), 0.065, trim)
        front.box(a - 0.035, a + 0.035, 1.99, 2.48, -0.08, 0.075, ivory)
    front.box(0, W, 2.42, 2.54, -0.12, 0.19, trim)
    front.box(0, W, 2.5, 2.61, 0.17, 0.64, '35383D')
    front.poly([(0, 2.61, 0.64), (W, 2.61, 0.64), (W - 0.66, H, -0.42), (0.66, H, -0.42)], roof)
    front.poly([(0, 2.54, 0.17), (W, 2.54, 0.17), (W, 2.61, 0.64), (0, 2.61, 0.64)], '303238')
    for x, X in [(0, 0.66), (W, W - 0.66)]:
        front.poly([(x, 2.61, 0.64), (X, H, -0.42), (x, H - 0.31, -0.48)], '373B41')
        front.poly([(x, 2.61, 0.64), (x, H - 0.31, -0.48), (x, 2.61, -0.48)], '383B40')
        front.beam((x, 2.61, 0.64), (X, H, -0.42), 0.065, '565960')
    front.box(0.62, W - 0.62, H - 0.075, H, -0.52, -0.37, '34383D')
    for i in range(1, 9):
        x = W * i / 9
        X = 0.66 + (W - 1.32) * i / 9
        front.beam((x, 2.62, 0.645), (X, H, -0.415), 0.017, '51555B')
    front.box(2.98, 6.25, 2.53, 3.25, 0.46, 0.76, '242427')
    front.box(3.04, 6.19, 2.58, 3.2, 0.76, 0.795, '383333')
    front.box(2.99, 6.24, 3.22, 3.27, 0.45, 0.81, '504943')
    front.box(5.03, 6.22, 1.29, 2.56, 0.105, 0.19, '372E29')
    front.panel(5.09, 6.16, 1.36, 2.49, 0.195, '76543B')
    front.panel(5.15, 6.1, 1.4, 1.74, 0.2, '49352E')
    for x in [2.14, 7.78]:
        front.box(x - 0.14, x + 0.14, 2.36, 2.43, 0.09, 0.26, '67553C')
        front.box(x - 0.09, x + 0.09, 2.31, 2.36, 0.13, 0.235, 'FFDA82')


def west_349(front, W, D, H):
    blue = '39758D'
    slate = '525E69'
    seam = '394D5D'
    fascia = '919DA3'
    metal = 'C3C2B8'
    glass = '203D50'
    deep = '172D3D'
    warm = 'D6BB90'
    front.box(0, W, 0, H - 0.37, -D, -0.48, blue)
    front.box(0.88, W - 0.88, H - 0.37, H, -D, -0.48, slate)
    front.box(0, W, 3.04, H - 0.37, -0.48, -0.27, blue)
    for a, b in [(0, 0.89), (W - 0.92, W)]:
        front.box(a, b, 0, 3.04, -0.48, 0.06, '526B79')
        front.box(a + 0.075, b - 0.075, 0.15, 2.95, 0.06, 0.095, '627C88')
        front.box(a, b, 0, 0.15, 0.06, 0.13, seam)
    front.box(0.89, W - 0.92, 2.81, 3.12, -0.48, -0.02, deep)
    for a, b in [(0.89, 6.86), (8.68, W - 0.92)]:
        front.box(a, b, 0, 0.31, -0.48, 0.015, '859498')
        front.box(a, b, 0.27, 0.37, 0.015, 0.135, warm)
        n = 5
        for i in range(n):
            l = a + (b - a) * i / n
            r = a + (b - a) * (i + 1) / n
            front.window(l, r, 0.37, 2.85, -0.165, metal, glass, 1, 1)
            front.panel(l + 0.074, r - 0.074, 0.45, 1.84, -0.07, ['344B55', '30454C', '3A5057'][i % 3])
            for j in range(4):
                x = l + 0.15 + j * 0.25
                front.panel(x, x + 0.028, 0.47, 1.81, -0.064, '607079')
            front.box(l + 0.04, r - 0.04, 1.82, 1.86, -0.06, -0.036, '839198')
            front.box(l + 0.03, r - 0.03, 2.54, 2.58, -0.07, -0.035, '61747E')
            if i in [1, 3, 4] and a < 2 or (i in [0, 1, 3] and a > 2):
                front.box(l + 0.085, r - 0.085, 2.01, 2.16, -0.045, 0.015, 'EF258B')
                front.box(l + 0.28, r - 0.28, 2.18, 2.27, -0.045, 0.02, 'FF56AA')
                front.box(l + 0.12, r - 0.12, 1.96, 2.005, -0.04, 0.018, 'B92670')
    for x in [6.86, 8.68]:
        front.box(x - 0.075, x + 0.075, 0, 2.98, -0.48, 0.065, fascia)
        front.box(x - 0.045, x + 0.045, 0.08, 2.88, 0.065, 0.105, metal)
    front.box(6.935, 8.605, 0, 0.095, -0.48, 0.16, warm)
    for a, b in [(6.935, 7.77), (7.77, 8.605)]:
        front.window(a, b, 0.095, 2.27, -0.385, metal, deep, 1, 1)
        front.box(a + 0.05, b - 0.05, 0.15, 0.34, -0.29, -0.265, '697B84')
        front.box(a + 0.05, b - 0.05, 1.02, 1.075, -0.29, -0.24, metal)
        x = 7.67 if a < 7 else 7.87
        front.box(x - 0.018, x + 0.018, 0.87, 1.27, -0.235, -0.17, warm)
    front.window(6.935, 8.605, 2.27, 2.85, -0.37, metal, '395162', 2, 1)
    front.box(0, W, 2.91, 3.06, -0.07, 0.82, seam)
    front.box(0, W, 3.06, 3.54, -0.09, 0.88, fascia)
    front.box(0, W, 3.04, 3.115, 0.88, 0.955, 'B3B8B5')
    front.box(0, W, 3.49, 3.59, 0.84, 0.96, '74828A')
    for i in range(1, 12):
        x = W * i / 12
        front.box(x - 0.012, x + 0.012, 3.12, 3.48, 0.88, 0.894, '74858E')
    for x, X in [(0, 0.95), (W, W - 0.95)]:
        front.poly([(x, 3.59, 0.89), (X, H - 0.21, -0.22), (x, H - 0.37, -0.48), (x, 3.59, -0.48)], blue)
    n = 20
    for i in range(n):
        a = W * i / n
        b = W * (i + 1) / n
        c = 0.95 + (W - 1.9) * i / n
        d = 0.95 + (W - 1.9) * (i + 1) / n
        front.poly([(a, 3.59, 0.89), (b, 3.59, 0.89), (d, H - 0.21, -0.22), (c, H - 0.21, -0.22)], ['596A77', '526472', '566875'][i % 3])
        front.beam((a, 3.59, 0.925), (c, H - 0.205, -0.185), 0.075, seam)
        front.beam((a + 0.052, 3.59, 0.94), (c + 0.052, H - 0.205, -0.17), 0.025, '7C8993')
    front.beam((W, 3.59, 0.91), (W - 0.95, H - 0.205, -0.2), 0.055, seam)
    front.box(0.85, W - 0.85, H - 0.22, H, -0.49, -0.15, '485762')
    front.box(0.83, W - 0.83, H - 0.08, H, -0.52, -0.1, '71818A')
    front.box(6.45, 9.14, 3.08, 3.58, 0.96, 1.09, '655543')
    front.box(6.51, 9.08, 3.125, 3.535, 1.09, 1.14, 'EDB64D')
    front.box(6.59, 9, 3.17, 3.49, 1.14, 1.155, 'FFDA78')
    for i in range(12):
        x = 1.04 + i * 1.23
        front.box(x - 0.065, x + 0.065, 2.85, 2.91, 0.56, 0.71, 'F6CF91')
        for j in range(3):
            u = x + 0.2 + j * 0.25
            front.box(u - 0.035, u + 0.035, 2.79 + 0.045 * (j % 2), 2.92, 0.635, 0.705, ['AC4671', 'D98485', '8C466B'][j])


def east_346(front, W, D, H):
    brick = '97684F'
    light = 'E5CBAE'
    cream = 'F5E1C2'
    dark = '242B31'
    glass = '263D47'
    blue = '133B88'
    front.box(0, W, 0, H, -D, -0.72, brick)
    front.box(0.16, W - 0.16, H - 0.04, H + 0.001, -D + 0.16, -0.9, '857E72')
    front.box(0, W, 3.05, H, -0.72, 0, brick)
    for a, b in [(0, 0.71), (W - 0.71, W)]:
        front.box(a, b, 0, 3.05, -0.72, 0, brick)
        front.box(a, b, 0, 0.15, 0, 0.055, 'B59277')
        for i in range(29):
            y = 0.18 + i * 0.098
            front.panel(a + 0.015, b - 0.015, y, y + 0.012, 0.006, 'D1A889')
            x = a + 0.09 + i % 2 * 0.21
            front.panel(x, x + 0.015, y + 0.012, y + 0.098, 0.007, 'D1A889')
        x = a + 0.08 if a == 0 else b - 0.18
        front.box(x, x + 0.1, 0.16, 3.05, 0.008, 0.04, light)
        x = b - 0.17 if a == 0 else a + 0.06
        front.box(x, x + 0.11, 0.16, 3.05, 0.008, 0.04, cream)
    for i in range(19):
        y = 3.08 + i * 0.102
        front.panel(0, W, y, y + 0.012, 0.005, 'CB9A76')
        for j in range(22):
            x = 0.04 + j * 0.422 + i % 2 * 0.21
            if x < W - 0.02:
                front.panel(x, x + 0.012, y + 0.012, y + 0.102, 0.006, 'C99775')
    front.box(0, W, H - 0.095, H, 0, 0.095, light)
    front.box(0.06, W - 0.06, 4.52, 4.575, 0.008, 0.065, light)
    front.box(0.06, W - 0.06, 4.45, 4.49, 0.008, 0.045, '754739')
    for i in range(14):
        x = 0.31 + i * 0.65
        for y in [4.19, 4.78]:
            front.box(x - 0.15, x + 0.15, y - 0.043, y + 0.043, 0.01, 0.042, light)
            front.box(x - 0.071, x + 0.071, y + 0.044, y + 0.108, 0.01, 0.041, cream)
            front.box(x - 0.071, x + 0.071, y - 0.108, y - 0.044, 0.01, 0.041, cream)
    for a, b in [(0.71, 3.49), (5.58, W - 0.71)]:
        front.box(a, b, 0, 0.61, -0.72, -0.05, dark)
        front.box(a, b, 0.61, 0.685, -0.72, 0.045, 'C89661')
        front.window(a, b, 0.685, 2.93, -0.152, dark, glass, 2, 1)
        if a < 1:
            front.panel(0.83, 2.05, 0.81, 2.54, -0.059, '65716B')
            front.panel(2.32, 3.22, 0.83, 2.26, -0.058, '849E91')
            front.box(2.31, 3.23, 0.76, 0.94, -0.05, -0.022, '378D82')
        else:
            front.panel(5.86, 6.67, 1.22, 2.24, -0.058, '857B70')
            front.panel(6.88, 7.94, 1.41, 2.45, -0.057, '32494B')
            front.panel(5.83, 6.69, 0.78, 1.09, -0.056, '64566A')
        front.box(a, b, 2.93, 3.05, -0.72, -0.045, dark)
        m = (a + b) / 2
        for x in [a + 0.055, m, b - 0.055]:
            front.box(x - 0.027, x + 0.027, 0.7, 2.91, -0.055, -0.015, '111F29')
        for i in range(13):
            x = a + 0.12 + i * (b - a - 0.24) / 12
            front.box(x - 0.018, x + 0.018, 0.72, 0.763, -0.048, -0.008, 'FFD379')
        for i in range(11):
            y = 0.85 + i * 0.185
            x = a + 0.092 if a < 1 else b - 0.092
            front.box(x - 0.022, x + 0.022, y, y + 0.044, -0.046, -0.006, 'FFE29A')
            x = b - 0.095 if a < 1 else a + 0.095
            front.box(x - 0.025, x + 0.025, y, y + 0.052, -0.045, 0.002, 'FFCA56')
    for x in [3.49, 5.48]:
        front.box(x, x + 0.1, 0, 3.05, -0.72, 0.018, dark)
    front.box(3.59, 5.48, 0, 0.08, -0.72, 0.025, 'AA9074')
    for a, b in [(3.59, 4.535), (4.535, 5.48)]:
        front.box(a, b, 0.08, 0.32, -0.72, -0.57, dark)
        front.window(a, b, 0.32, 2.42, -0.67, '192328', '172F40', 1, 1)
        front.box(a, b, 2.42, 2.51, -0.72, -0.56, dark)
        x = 4.45 if a < 4 else 4.62
        front.box(x - 0.018, x + 0.018, 1.02, 1.43, -0.57, -0.49, 'D3AB6A')
    front.window(3.59, 5.48, 2.51, 3.05, -0.67, dark, glass, 2, 1)
    front.box(0.66, W - 0.66, 2.96, 3.07, -0.04, 0.12, '172334')
    a = 0.34
    b = W - 0.34
    front.poly([(a, 3.98, 0.035), (b, 3.98, 0.035), (W - 0.09, 2.86, 1.15), (0.09, 2.86, 1.15)], blue)
    for x, u in [(a, 0.09), (b, W - 0.09)]:
        front.poly([(x, 3.98, 0.035), (u, 2.86, 1.15), (u, 2.86, 0.035)], '122F76')
    front.box(0.09, W - 0.09, 2.58, 2.86, 1.105, 1.16, '102D68')
    front.box(0.09, W - 0.09, 2.63, 2.675, 1.12, 1.18, '102959')
    for i in range(1, 8):
        t = i / 8
        front.beam((a + (b - a) * t, 3.987, 0.04), (0.09 + (W - 0.18) * t, 2.87, 1.15), 0.014, '2453AA')
    for i in range(16):
        t = i * pi / 8
        u = (i + 1) * pi / 8

        def p(v):
            return (W / 2 + 0.33 * cos(v), 3.35 + 0.15 * sin(v), 0.68 - 0.15 * sin(v))
        front.poly([(W / 2, 3.35, 0.68), p(t), p(u)], 'E7D9B6')


def east_354(front, W, D, H):
    wall = 'DEDCD3'
    stone = 'EFECE2'
    shade = 'BFBDB3'
    black = '25292B'
    glass = '182D39'
    red = 'BD1826'
    front.box(0, W, 0, H, -D, -0.82, wall)
    front.box(0.15, W - 0.15, H - 0.025, H + 0.002, -D + 0.15, -0.94, '918A7D')
    front.box(0, W, 4.14, H, -0.82, 0, wall)
    for a, b in [(0, 0.39), (1.65, 1.96), (3.88, 4.17), (5.42, W)]:
        front.box(a, b, 0, 4.14, -0.82, 0, wall)
    for a, b in [(0.39, 1.65), (4.17, 5.42)]:
        front.box(a, b, 0, 0.95, -0.82, 0, wall)
        front.box(a, b, 0.95, 1.015, -0.82, 0.075, stone)
        front.window(a, b, 1.015, 3.25, -0.135, black, glass, 1, 1)
        front.box(a + 0.09, b - 0.09, 2.18, 2.215, -0.044, -0.011, '293C42')
        front.box(a + 0.18, a + 0.41, 1.19, 1.34, -0.043, -0.012, '9CA5A0')
        front.box(a, b, 3.25, 3.36, -0.82, -0.015, black)
        front.window(a, b, 3.36, 4.14, -0.14, black, 'A87345', 1, 1)
        front.box(a + 0.08, b - 0.08, 3.87, 4.06, -0.045, -0.012, '523F31')
        front.box(a - 0.035, a + 0.045, 0.98, 4.16, -0.04, 0.065, black)
        front.box(b - 0.045, b + 0.035, 0.98, 4.16, -0.04, 0.065, black)
        front.box(a - 0.035, b + 0.035, 4.1, 4.18, -0.04, 0.065, black)
        front.box(a + 0.08, b - 0.08, 3.4, 3.45, -0.044, -0.015, 'CB9055')
        front.box(a + 0.09, b - 0.09, 1.07, 1.115, -0.042, -0.01, '405465')
        front.box(a + 0.06, b - 0.06, 2.54, 2.578, -0.044, -0.008, '374651')
    for i in range(41):
        y = 0.08 + i * 0.098
        for a, b in [(0, 0.35), (1.69, 1.96), (3.88, 4.13), (5.46, W)]:
            front.panel(a, b, y, y + 0.009, 0.003, 'CBBFAE')
        if y < 0.94:
            for a, b in [(0.35, 1.69), (4.13, 5.46)]:
                front.panel(a, b, y, y + 0.009, 0.003, 'CBBFAE')
    front.box(1.96, 3.88, 2.78, 3.34, -0.82, 0, wall)
    front.window(1.96, 3.88, 3.34, 4.14, -0.15, black, 'A57751', 1, 1)
    for x in [2.14, 3.22]:
        front.box(x, x + 0.39, 3.415, 3.67, -0.056, -0.022, '594A40')
    front.box(1.92, 3.92, 4.1, 4.18, -0.05, 0.06, black)
    for x in [1.96, 3.82]:
        front.box(x, x + 0.06, 3.31, 4.14, -0.08, 0.055, black)
    front.box(1.86, 3.98, 3.22, 3.33, 0, 0.14, stone)
    front.box(1.9, 3.94, 3.11, 3.22, 0, 0.09, shade)
    front.box(1.85, 3.99, 3.05, 3.13, 0.01, 0.16, stone)
    front.box(1.96, 3.88, 0, 0.085, -0.82, 0.07, 'B4A28B')
    for a, b in [(1.96, 2.45), (3.34, 3.88)]:
        front.box(a, b, 0.085, 0.24, -0.82, -0.63, black)
        front.window(a, b, 0.24, 2.56, -0.75, black, '493F37', 1, 1)
    front.box(2.45, 3.34, 0.085, 2.56, -0.82, -0.62, red)
    front.window(2.54, 3.25, 0.55, 2.32, -0.602, '8D1922', '182D35', 1, 1)
    front.box(3.04, 3.17, 1.39, 1.52, -0.505, -0.482, 'D8D6C7')
    front.box(3.02, 3.16, 0.67, 0.78, -0.504, -0.48, 'E5DFCA')
    front.box(2.53, 3.26, 0.19, 0.38, -0.62, -0.595, '95202A')
    front.box(3.19, 3.235, 0.87, 1.21, -0.5, -0.43, 'E2BE85')
    front.box(1.96, 3.88, 2.56, 2.78, -0.82, -0.59, black)
    front.poly([(1.93, 2.98, 0.03), (3.91, 2.98, 0.03), (4.02, 2.6, 0.77), (1.82, 2.6, 0.77)], '22282A')
    for x, u in [(1.93, 1.82), (3.91, 4.02)]:
        front.poly([(x, 2.98, 0.03), (u, 2.6, 0.77), (u, 2.6, 0.03)], '141A1E')
    front.box(1.82, 4.02, 2.45, 2.6, 0.73, 0.79, '151B20')
    for i in range(14):
        y = 4.19 + i * 0.103
        front.panel(0, W, y, y + 0.012, 0.004, 'CDC2B0')
    for y, h, d, c in [(4.76, 0.06, 0.065, shade), (4.82, 0.1, 0.12, stone), (4.92, 0.045, 0.075, shade), (5.39, 0.06, 0.065, stone), (5.45, 0.07, 0.11, shade), (5.52, 0.12, 0.16, stone), (5.64, 0.06, 0.19, 'D6C9B5')]:
        front.box(0, W, y, y + h, 0.006, d, c)
    for x in [1.39, 2.89, 4.39]:
        for r, z, c in [(0.125, 0.046, shade), (0.095, 0.065, stone)]:
            front.extrude([(x + r * cos(i * pi / 6), 5.18 + r * sin(i * pi / 6)) for i in range(12)], 0.01, z, c)


def west_365(front, W, D, H):
    wall = '958F77'
    cap = 'C9BFA2'
    edge = '716C58'
    trim = 'E9DDBD'
    metal = '35444A'
    glass = '243F50'
    blue = '203F70'
    gold = 'D9AE59'
    front.box(0, W, 0, 5.95, -D, -0.32, wall)
    front.box(0, W, 4.38, 6.18, -0.32, 0, wall)
    front.box(0.12, W - 0.12, 5.95, 6.08, -D + 0.12, -0.34, '887F70')
    front.box(0, 0.17, 5.95, 6.18, -D, -0.32, edge)
    front.box(W - 0.17, W, 5.95, 6.18, -D, -0.32, edge)
    front.box(0, W, 5.95, 6.16, -D, -D + 0.16, edge)
    front.extrude([(5.1, 6.18), (5.1, 6.32), (7.65, 6.7), (10.18, 6.32), (10.18, 6.18)], -0.34, 0, wall)
    for a, b in [(0, 5.1), (10.18, W)]:
        front.box(a, b, 6.12, 6.21, -0.37, 0.065, cap)
    for a, y, b, v in [(5.1, 6.32, 7.65, 6.7), (7.65, 6.7, 10.18, 6.32)]:
        front.beam((a, y - 0.045, 0.035), (b, v - 0.045, 0.035), 0.09, cap)
    for x in [1.95, 7.65, 13.25]:
        for s in [-1, 1]:
            front.beam((x, 5.43, 0.135), (x + s * 0.34, 5.72, 0.135), 0.08, 'B58B46')
            front.beam((x + s * 0.13, 5.42, 0.14), (x + s * 0.5, 5.48, 0.14), 0.075, gold)
        front.box(x - 0.055, x + 0.055, 5.17, 5.41, 0.06, 0.15, 'B58B46')
        for i in range(8):
            t = i * pi / 4
            u = (i + 1) * pi / 4
            front.poly([(x, 5.48, 0.065), (x + 0.31 * cos(t), 5.48 + 0.22 * sin(t), 0.065), (x + 0.31 * cos(u), 5.48 + 0.22 * sin(u), 0.065)], gold)
        front.box(x - 0.09, x + 0.09, 5.34, 5.65, 0.067, 0.11, 'A97E3C')
        for s in [-1, 1]:
            front.beam((x, 5.43, 0.12), (x + s * 0.48, 5.58, 0.12), 0.065, gold)
    front.box(0, W, 4.37, 4.52, -0.34, 0.12, edge)
    front.box(0, W, 4.48, 4.57, -0.36, 0.18, cap)
    front.box(0, W, 4.32, 4.39, -0.33, 0.065, trim)
    bays = [(0.35, 5.06), (5.39, 9.58), (9.91, 14.88)]
    for a, b in [(0, 0.35), (5.06, 5.39), (9.58, 9.91), (14.88, W)]:
        front.box(a, b, 0, 4.37, -0.32, 0.015, wall)
        front.box(a, b, 0, 0.27, 0.016, 0.07, edge)
    for a, b in bays:
        front.box(a, b, 2.78, 4.37, -0.32, -0.12, metal)
        front.window(a + 0.035, b - 0.035, 3.02, 4.15, -0.105, 'AFA999', '192E40', 7, 1)
        front.box(a - 0.035, b + 0.035, 2.95, 3.04, -0.14, 0.075, cap)
        front.box(a - 0.03, b + 0.03, 4.14, 4.21, -0.14, 0.055, trim)
        for j in range(25):
            x = a + 0.035 + (b - a - 0.07) * j / 24
            for y in [3.015, 4.18]:
                front.panel(x - 0.034, x + 0.034, y - 0.034, y + 0.034, 0.085, 'FFF1FF')
        for x in [a + 0.035, b - 0.035]:
            for j in range(1, 7):
                y = 3.015 + j * 0.166
                front.panel(x - 0.032, x + 0.032, y - 0.032, y + 0.032, 0.086, 'FFF1FF')

    def display(a, b, n):
        front.box(a, b, 0, 0.4, -0.32, -0.025, edge)
        front.box(a, b, 0.34, 0.43, -0.04, 0.055, cap)
        front.window(a, b, 0.43, 2.8, -0.15, metal, glass, n, 1)
        front.box(a, b, 2.32, 2.39, -0.065, 0.018, metal)
        for i in range(n):
            x = a + (i + 0.5) * (b - a) / n
            front.panel(x - 0.035, x + 0.035, 0.53, 2.22, -0.045, '466274')

    def door(a, b):
        front.box(a, b, 0, 0.09, -0.32, 0.08, cap)
        front.window(a + 0.055, b - 0.055, 0.1, 2.35, -0.31, metal, '193343', 1, 1)
        front.window(a + 0.055, b - 0.055, 2.36, 2.79, -0.305, metal, glass, 2, 1)
        front.box(b - 0.23, b - 0.19, 0.87, 1.33, -0.21, -0.14, gold)
        for x in [a, b - 0.055]:
            front.box(x, x + 0.055, 0.09, 2.8, -0.32, -0.025, metal)
    display(0.35, 3.7, 3)
    door(3.7, 5.06)
    display(5.39, 8.37, 3)
    door(8.37, 9.58)
    door(9.91, 11.12)
    display(11.12, 14.88, 3)
    for a, b in [(0.02, 5.22), (5.22, 9.76), (9.76, W - 0.02)]:
        front.poly([(a, 2.98, 0.07), (b, 2.98, 0.07), (b, 2.51, 0.93), (a, 2.51, 0.93)], blue)
        front.box(a, b, 2.32, 2.51, 0.87, 0.93, '193D65')
        for x in [a, b]:
            front.poly([(x, 2.98, 0.07), (x, 2.51, 0.93), (x, 2.51, 0.07)], '183858')
        for j in range(1, 6):
            x = a + (b - a) * j / 6
            front.beam((x, 2.985, 0.08), (x, 2.515, 0.93), 0.018, '41678B')
        for j in range(6):
            x = a + (j + 0.5) * (b - a) / 6
            front.box(x - 0.036, x + 0.036, 2.35, 2.43, 0.935, 0.975, 'FFCC78')


def east_365(front, W, D, H):
    brick = '874A38'
    sand = 'D8BD91'
    cream = 'EBD7B6'
    trim = '403B32'
    glass = '203C50'
    front.box(0, W, 0, H, -D, -0.76, brick)
    front.box(0.14, W - 0.14, H - 0.025, H + 0.002, -D + 0.14, -0.88, '8D8374')
    front.box(0, W, 4.08, H, -0.76, 0, brick)
    for i in range(14):
        y = 4.13 + i * 0.102
        front.panel(0, W, y, y + 0.009, 0.005, 'B96D51')
        for j in range(30):
            x = 0.12 + j * 0.46 + 0.23 * (i % 2)
            if x < W - 0.02:
                front.panel(x, x + 0.011, y + 0.009, y + 0.102, 0.006, 'BA7056')
    front.box(0, W, H - 0.095, H, 0, 0.095, 'E6C9A2')
    front.box(0, W, 4.035, 4.13, 0, 0.12, cream)
    front.box(0, W, 3.96, 4.035, 0, 0.075, 'AF905F')
    for x in [4.55, 9.04]:
        for r, d, c in [(0.205, 0.075, 'B59069'), (0.17, 0.11, cream), (0.105, 0.13, 'DFBF92')]:
            front.extrude([(x + r * cos(i * pi / 8), 4.87 + 1.38 * r * sin(i * pi / 8)) for i in range(16)], 0.008, d, c)
    for a, b in [(0, 0.29), (4.37, 4.68), (8.86, 9.19), (13.49, W)]:
        front.box(a, b, 0, 3.96, -0.76, 0.025, sand)
        front.box(a - 0.015 if a > 0 else a, min(W, b + 0.015), 0, 0.23, 0.025, 0.105, 'C39B69')
        front.box(a, b, 0.23, 3.71, 0.025, 0.092, cream)
        front.box(max(0, a - 0.06), min(W, b + 0.06), 3.71, 3.84, 0.025, 0.16, 'C4A477')
        front.box(max(0, a - 0.09), min(W, b + 0.09), 3.84, 3.96, 0.025, 0.2, cream)
    for a, b, c in [(0.29, 4.37, '46493B'), (4.68, 8.86, sand), (9.19, 13.49, 'C5A476')]:
        front.box(a, b, 2.64, 3.96, -0.76, -0.014, c)
        if a > 4:
            for i in range(1, 24):
                x = a + (b - a) * i / 24
                front.panel(x, x + 0.012, 2.69, 3.93, -0.009, 'B69A71')
    for x in [9.48, 12.41]:
        front.box(x, x + 0.56, 3.28, 3.79, -0.01, 0.032, trim)
        for i in range(6):
            front.box(x + 0.025, x + 0.535, 3.309 + i * 0.078, 3.338 + i * 0.078, 0.032, 0.067, '887356')
    front.window(0.32, 4.34, 2.72, 3.94, 0.002, '736D59', '344B48', 4, 1)
    for i in range(5):
        x = 0.36 + i * 0.985
        for j in range(10):
            y = 2.78 + j * 0.12
            front.box(x - 0.031, x + 0.031, y, y + 0.062, 0.095, 0.147, 'FFF8DA')
    for i in range(33):
        x = 0.37 + i * 0.121
        front.box(x, x + 0.057, 3.9, 3.957, 0.094, 0.145, 'FFF8DA')
    front.box(0.31, 4.35, 2.34, 2.72, -0.12, 0.14, '823D36')
    front.box(0.34, 4.32, 2.38, 2.68, 0.14, 0.161, '973F38')
    front.box(0.35, 4.31, 2.68, 2.716, 0.14, 0.178, 'E9C99E')

    def display(a, b, h, n):
        front.box(a, b, 0, h, -0.76, -0.045, '80664C')
        front.box(a, b, h, h + 0.08, -0.76, 0.048, 'E1B677')
        front.window(a, b, h + 0.08, 2.34, -0.14, trim, glass, n, 1)
        front.box(a, b, 2.34, 2.64, -0.76, -0.038, trim)

    def entry(a, b):
        front.box(a, b, 0, 0.075, -0.76, 0.04, 'B8A187')
        for x in [a, b - 0.075]:
            front.box(x, x + 0.075, 0.075, 2.64, -0.76, 0.018, trim)
        front.window(a + 0.075, b - 0.075, 0.075, 2.29, -0.702, trim, '18303D', 1, 1)
        front.box(a + 0.075, b - 0.075, 2.29, 2.64, -0.76, -0.56, trim)
        front.box(b - 0.22, b - 0.185, 0.87, 1.19, -0.6, -0.52, 'DDB373')
    entry(0.29, 1.58)
    display(1.58, 4.37, 0.46, 2)
    display(4.68, 6.91, 0.76, 2)
    front.panel(4.81, 6.79, 0.9, 2.21, -0.048, '9C8969')
    front.box(5.65, 5.72, 0.86, 2.26, -0.044, 0.015, 'D2B886')
    front.box(4.75, 6.86, 1.03, 1.13, -0.04, 0.024, 'E6CA99')
    entry(6.91, 8.05)
    display(8.05, 8.86, 0.76, 1)
    display(9.19, 12.1, 0.54, 2)
    entry(12.1, 13.49)
    for a, b, c, v in [(4.56, 8.98, 'E9D3A8', 'D8BC8C'), (9.1, 13.55, '146044', '0A4837')]:
        front.poly([(a + 0.12, 3.14, 0.02), (b - 0.12, 3.14, 0.02), (b, 2.48, 1.02), (a, 2.48, 1.02)], c)
        for x, u in [(a + 0.12, a), (b - 0.12, b)]:
            front.poly([(x, 3.14, 0.02), (u, 2.48, 1.02), (u, 2.48, 0.02)], v)
        front.box(a, b, 2.19, 2.48, 0.98, 1.04, v)
        front.box(a, b, 2.18, 2.22, 1.015, 1.055, c)
    for x, y, w, h, c in [(2.13, 0.73, 1.72, 1.38, 'E066BD'), (0.48, 1.89, 0.91, 0.26, 'E392CF'), (2.48, 1.62, 0.88, 0.29, '44CAB1'), (9.61, 1.05, 1.28, 0.73, 'F34135'), (11.16, 1.72, 0.64, 0.35, 'D75A91')]:
        for u in [x, x + w]:
            front.box(u, u + 0.035, y, y + h, -0.041, 0.004, c)
        for u in [y, y + h]:
            front.box(x, x + w + 0.035, u, u + 0.035, 0.005, 0.034, c)


def east_378(front, W, D, H):
    sage = 'A4AA8A'
    light = 'E9DFC1'
    cream = 'F8EBCF'
    shade = '777D65'
    dark = '45483E'
    glass = '344955'
    wood = '80543C'
    gold = 'D5B783'
    front.box(0, W, 0, H - 0.83, -D, -0.48, sage)
    front.box(0, W, 2.72, H - 0.83, -0.48, 0, sage)
    front.box(0, W, H - 0.83, H - 0.69, -D, 0.08, shade)
    for i in range(42):
        y = 2.83 + i * 0.181
        if y < H - 0.87:
            front.box(0.05, W - 0.05, y, y + 0.024, 0, 0.024, '858E74')
    for x in [0, W - 0.22]:
        front.box(x, x + 0.22, 2.69, H - 0.72, 0, 0.09, 'B8B99A')
    for y, h, z, c in [(2.61, 0.12, 0.22, shade), (2.73, 0.13, 0.32, light), (2.86, 0.09, 0.19, cream), (3.01, 0.055, 0.09, shade), (9.92, 0.1, 0.12, light), (10.04, 0.13, 0.22, shade), (10.17, 0.16, 0.29, light), (10.33, 0.09, 0.34, cream), (10.42, 0.15, 0.17, shade), (10.57, 0.13, 0.28, light), (10.7, 0.17, 0.38, cream)]:
        if y >= 10.17:
            for a, b in [(0, 4.43), (8.65, W)]:
                front.box(a, b, y, y + h, 0, z, c)
        else:
            front.box(0, W, y, y + h, 0, z, c)
    for i in range(18):
        x = 0.19 + i * 0.737
        front.box(x, x + 0.14, 9.91, 10.19, 0.03, 0.21, light)
        front.box(x - 0.035, x + 0.175, 10.12, 10.19, 0.21, 0.26, cream)
    for x in [1.67, 4.35, 7.03, 9.71]:
        for y in [4.48, 7.37]:
            w = 1.02
            front.box(x - 0.12, x + w + 0.12, y - 0.1, y + 1.93, 0.025, 0.065, shade)
            front.window(x, x + w, y, y + 1.75, 0.069, light, glass, 1, 2)
            front.box(x + 0.48, x + 0.54, y + 0.88, y + 1.69, 0.16, 0.184, 'B9B598')
            for a in [x - 0.09, x + w]:
                front.box(a, a + 0.09, y - 0.04, y + 1.83, 0.07, 0.19, cream)
                front.box(a - 0.025, a + 0.115, y + 1.65, y + 1.82, 0.19, 0.235, gold)
            front.box(x - 0.15, x + w + 0.15, y - 0.1, y + 0.015, 0.07, 0.25, light)
            front.box(x - 0.11, x + w + 0.11, y - 0.17, y - 0.1, 0.07, 0.16, shade)
            front.box(x - 0.14, x + w + 0.14, y + 1.79, y + 1.91, 0.07, 0.24, light)
            front.box(x - 0.2, x + w + 0.2, y + 1.91, y + 1.98, 0.04, 0.28, cream)
            front.panel(x + 0.09, x + w - 0.09, y + 0.1, y + 0.19, 0.164, '45616A')
    for x in [0.72, 3.28, 8.53, 11.09]:
        front.box(x, x + 1.27, 9.48, 9.83, 0.025, 0.09, light)
        front.panel(x + 0.09, x + 1.18, 9.55, 9.76, 0.095, '47564F')
    m = W / 2
    front.box(m - 2.1, m + 2.1, 9.98, 10.92, 0, 0.325, sage)
    front.box(m - 1.61, m + 1.61, 10.19, 10.86, 0.325, 0.34, 'C9C7A4')
    for i in range(12):
        a = pi * i / 12
        b = pi * (i + 1) / 12
        p = (m + 1.6 * cos(a), 10.85 + 0.78 * sin(a))
        q = (m + 1.6 * cos(b), 10.85 + 0.78 * sin(b))
        front.extrude([(m, 10.84), p, q], -0.47, 0.345, 'C9C7A4')
        front.beam((p[0], p[1], 0.4), (q[0], q[1], 0.4), 0.16, cream)
        front.beam((m + 1.34 * cos(a), 10.81 + 0.61 * sin(a), 0.37), (m + 1.34 * cos(b), 10.81 + 0.61 * sin(b), 0.37), 0.09, gold)
    for x in [m - 2.12, m + 1.72]:
        front.box(x, x + 0.4, 10.3, 11.04, 0.08, 0.38, light)
        front.box(x - 0.06, x + 0.46, 10.96, 11.09, 0.07, 0.44, cream)
    front.box(1.42, 9.98, 0, 2.65, -0.48, -0.045, light)
    front.box(0, W, 2.47, 2.61, -0.045, 0.15, 'B5B59B')
    front.box(1.55, 3.02, 0.18, 2.5, -0.045, 0.012, sage)
    for i in range(7):
        x = 3.1 + i * 0.96
        front.window(x, x + 0.87, 0.57, 2.48, -0.038, cream, glass, 1, 1)
        front.box(x, x + 0.87, 0.13, 0.5, -0.04, 0.02, 'B6B89E')
        front.box(x - 0.035, x + 0.91, 0.49, 0.59, 0.025, 0.115, light)
        if i == 1:
            for y in [1.03, 1.53, 2.02]:
                front.box(x + 0.04, x + 0.83, y, y + 0.045, 0.055, 0.084, wood)
            front.box(x + 0.41, x + 0.46, 0.62, 2.43, 0.055, 0.084, wood)
    for x in [0, 1.34, 2.99, 9.87, 11.93, 12.86]:
        front.box(x, x + 0.2, 0, 2.65, -0.48, 0.12, light)
        front.box(x - 0.035, x + 0.235, 2.4, 2.61, 0.12, 0.19, cream)
    for x, w in [(0.2, 1.14), (10.07, 1.86), (12.13, 0.73)]:
        front.panel(x, x + w, 0, 2.61, -0.475, dark)
        front.window(x + 0.09, x + w - 0.09, 0.22, 2.35, -0.46, wood, glass, 1, 2)
        front.box(x, x + w, 0, 0.09, -0.47, 0.18, gold)
    for x in [1.65, 11.58]:
        front.box(x, x + 0.17, 1.98, 2.26, 0.015, 0.23, '9D713E')
        front.box(x + 0.025, x + 0.145, 2.02, 2.21, 0.23, 0.27, 'FFE19A')


def west_378(front, W, D, H):
    stucco = 'D8BFB5'
    light = 'EBD5C8'
    shade = 'AA9087'
    dark = '443F3E'
    glass = '263F4A'
    sill = 'D4AC85'
    front.box(0, W, 0, 7.36, -D, -0.36, stucco)
    front.box(0, W, 3.15, 7.67, -0.36, 0, stucco)
    front.box(0.15, W - 0.15, 7.36, 7.43, -D + 0.15, -0.4, '988B83')
    for x in [0, W - 0.16]:
        front.box(x, x + 0.16, 7.36, 7.66, -D, -0.36, stucco)
    front.box(0.16, W - 0.16, 7.36, 7.61, -D, -D + 0.15, stucco)
    front.extrude([(4.23, 7.67), (5.58, H), (6.93, 7.67)], -0.37, 0, stucco)
    for a, b in [(0, 4.23), (6.93, W)]:
        front.box(a, b, 7.57, 7.71, -0.39, 0.095, light)
        front.box(a, b, 7.38, 7.46, 0, 0.055, shade)
        front.box(a + 0.25, b - 0.23, 6.94, 7.015, 0, 0.045, shade)
    for x in [0.04, 4.07, 6.79, W - 0.33]:
        front.box(x, x + 0.29, 3.24, 7.86, 0, 0.085, stucco)
        front.box(x - 0.035, x + 0.325, 7.76, 7.9, -0.38, 0.155, light)
        front.box(x - 0.012, x + 0.3, 7.64, 7.72, 0.085, 0.125, shade)
        front.box(x + 0.085, x + 0.205, 6.92, 7.06, 0.086, 0.112, shade)
    for a, y, b, v in [(4.23, 7.67, 5.58, H), (5.58, H, 6.93, 7.67)]:
        front.beam((a, y - 0.055, 0.065), (b, v - 0.055, 0.065), 0.105, light)
        front.beam((a, y - 0.26, 0.025), (b, v - 0.26, 0.025), 0.052, shade)
    for a, b in [(4.82, 5.58), (6.34, 5.58)]:
        front.beam((a, 6.85, 0.035), (b, 7.08, 0.035), 0.052, shade)

    def upper(a, b, bottom, wide):
        front.panel(a - 0.09, b + 0.09, bottom - 0.08, 6.23, 0.012, shade)
        front.box(a - 0.055, b + 0.055, bottom - 0.05, 6.19, 0.015, 0.065, dark)
        if wide:
            for l, r in [(a, a + 0.67), (a + 0.71, b - 0.71), (b - 0.67, b)]:
                color = '63777A' if l != a and r != b else '293E45'
                front.window(l, r, bottom, 6.12, 0.071, dark, color, 1, 1)
                if l == a or r == b:
                    front.box(l, r, 5.47, 5.535, 0.16, 0.175, dark)
            front.box((a + b) / 2 - 0.018, (a + b) / 2 + 0.018, bottom, 6.12, 0.16, 0.18, '526064')
        else:
            front.window(a, b, bottom, 6.12, 0.071, dark, glass, 1, 2)
        front.box(a - 0.11, b + 0.11, bottom - 0.12, bottom - 0.035, 0.018, 0.21, sill)
        front.box(a - 0.08, b + 0.08, 6.19, 6.26, 0.012, 0.105, light)
    upper(0.88, 3.42, 4.52, True)
    upper(4.79, 5.29, 4.91, False)
    upper(5.85, 6.35, 4.91, False)
    upper(7.74, 10.21, 4.52, True)
    front.box(0, W, 3.38, 3.45, 0, 0.065, light)
    for a, b in [(0, 0.45), (4.55, 4.99), (6.22, 6.72), (10.72, W)]:
        front.box(a, b, 0, 3.15, -0.36, 0, stucco)
        front.box(a, b, 0, 0.25, 0, 0.065, shade)
    front.box(4.99, 6.22, 2.23, 3.15, -0.36, 0, stucco)
    front.box(5, 6.21, 0, 0.1, -0.36, 0.08, sill)
    front.window(5.04, 6.17, 0.1, 2.22, -0.32, dark, '839C95', 1, 1)
    front.panel(5.13, 6.08, 1.94, 2.14, -0.215, '263535')
    for x in [4.99, 6.15]:
        front.box(x, x + 0.07, 0.1, 2.24, -0.35, 0.045, dark)
    front.box(4.98, 6.23, 2.19, 2.3, -0.35, 0.055, dark)
    front.box(6, 6.045, 0.9, 1.3, -0.22, -0.155, sill)
    for a, b, door in [(0.45, 4.55, 3.51), (6.72, 10.72, 9.68)]:
        front.box(a, b, 2.89, 3.15, -0.36, 0, stucco)
        front.box(a, door, 0, 0.27, -0.36, -0.035, shade)
        front.box(a, door, 0.24, 0.32, -0.045, 0.065, sill)
        g = 'D9A956' if a > 6 else glass
        front.window(a, door, 0.32, 2.4, -0.145, dark, g, 2, 1)
        front.window(a, b, 2.4, 2.89, -0.14, dark, g, 4, 1)
        front.window(door, b, 0.08, 2.4, -0.31, dark, 'B98B44' if a > 6 else '1E3543', 1, 1)
        if a > 6:
            front.box(a, door, 0.54, 0.63, -0.05, 0.005, '886139')
            front.box(door, b, 1.83, 1.9, -0.21, -0.16, dark)
        front.box(door, b, 0, 0.08, -0.36, 0.045, sill)
        front.box(door - 0.045, door + 0.035, 0.08, 2.4, -0.34, 0.01, dark)
        front.box(b - 0.18, b - 0.14, 0.86, 1.28, -0.22, -0.16, sill)
        front.box(a - 0.14, b + 0.14, 2.83, 2.98, 0.015, 0.4, dark)
    front.poly([(0.4, 2.9, 0.35), (4.57, 2.9, 0.35), (4.57, 2.63, 0.85), (0.4, 2.63, 0.85)], '8DA8A4')
    front.box(0.4, 4.57, 2.54, 2.64, 0.8, 0.86, '607F80')
    for i in range(19):
        x = 0.41 + i * 0.218
        front.extrude([(x, 2.55), (x + 0.109, 2.47), (x + 0.218, 2.55)], 0.81, 0.87, 'A8BDB6')
    front.box(8.02, 10.45, 3.06, 3.69, 0.07, 0.16, dark)
    front.panel(8.1, 10.37, 3.13, 3.61, 0.17, 'F0DFC0')
    front.box(9.2, 9.26, 3.13, 3.61, 0.17, 0.19, dark)
    front.box(6.96, 7.04, 3.03, 3.77, 0.07, 0.78, dark)
    front.box(6.93, 7.07, 3.15, 3.65, 0.23, 0.74, 'CFB995')


def west_394(front, W, D, H):
    wall = '91B8C5'
    cream = 'F3E4C8'
    shadow = '628994'
    trim = 'E4D3B5'
    glass = '243E50'
    frame = '34494C'
    roof = '39484F'
    front.box(0, W, 0, 3.75, -D, -0.36, wall)
    front.box(0, 3.56, 3.32, 4.3, -0.36, 0, wall)
    front.box(0, 3.56, 3.75, 4.12, -D, -0.36, '899498')
    front.box(0, 3.56, 4.21, 4.33, -0.4, 0.105, cream)
    front.box(0, 3.56, 4.11, 4.2, -0.38, 0.055, shadow)
    front.box(3.56, W, 3.32, 7.76, -0.36, 0, wall)
    front.box(3.56, W, 3.75, 7.66, -D, -0.36, wall)
    front.box(3.73, W - 0.17, 7.66, 7.76, -D + 0.18, -0.4, '818787')
    for x in [3.56, W - 0.17]:
        front.box(x, x + 0.17, 7.66, 8.45, -D, -0.36, roof)
    front.box(3.73, W - 0.17, 7.66, 8.45, -D, -D + 0.17, roof)
    front.box(3.56, W, 7.34, 7.46, 0, 0.11, shadow)
    front.box(3.53, W, 7.44, 7.55, 0, 0.21, cream)
    front.box(3.5, W, 7.64, 7.79, -0.38, 0.35, trim)
    front.box(3.46, W, 7.77, 7.87, -0.39, 0.53, roof)
    front.poly([(3.46, 7.87, 0.53), (W, 7.87, 0.53), (W, 8.53, 0.03), (3.46, 8.53, 0.03)], '303C43')
    front.box(3.48, W, 7.79, 7.85, 0.53, 0.59, '536069')
    for x in [3.46, W]:
        front.poly([(x, 7.87, 0.53), (x, 8.53, 0.03), (x, 8.53, -0.37), (x, 7.87, -0.37)], '303E44')
    front.box(3.45, W, 8.51, H, -0.39, 0.105, '293B43')
    for i in range(13):
        x = 3.87 + i * 1.19
        front.box(x - 0.075, x + 0.075, 7.24, 7.64, 0.015, 0.24, cream)
        front.box(x - 0.11, x + 0.11, 7.52, 7.65, 0.24, 0.3, trim)
    for x in [5.22, 7.43, 9.73, 12.74, 14.89, 16.98]:
        a = x - 0.45
        b = x + 0.45
        front.panel(a - 0.15, b + 0.15, 4.72, 6.89, 0.012, shadow)
        front.window(a, b, 4.91, 6.61, 0.03, '625E54', '324953', 2, 1)
        front.box(a, b, 6.16, 6.23, 0.12, 0.15, '938A77')
        front.box(a, b, 5.87, 5.91, 0.125, 0.155, '716C60')
        for l in [a - 0.09, b]:
            front.box(l, l + 0.09, 4.85, 6.69, 0.02, 0.145, cream)
        front.box(a - 0.13, b + 0.13, 4.77, 4.89, 0.015, 0.21, trim)
        front.box(a - 0.1, b + 0.1, 6.61, 6.76, 0.015, 0.17, cream)
        front.box(a - 0.16, b + 0.16, 6.76, 6.86, 0.01, 0.235, trim)
        front.box(x - 0.075, x + 0.075, 6.56, 6.78, 0.17, 0.205, cream)
    front.box(0, W, 3.25, 3.43, -0.36, 0.18, shadow)
    front.box(0, W, 3.43, 3.55, -0.37, 0.35, cream)
    front.box(0, W, 3.15, 3.27, -0.36, 0.44, frame)
    for a, b in [(0, 0.25), (1.39, 1.61), (3.44, 3.73), (7.03, 7.34), (10.07, 10.34), (13.54, 13.93), (18.29, W)]:
        front.box(a, b, 0, 3.15, -0.36, 0.02, wall)
        front.box(a, b, 0, 0.36, 0.02, 0.09, shadow)
        front.box(a, b, 2.96, 3.15, 0.02, 0.12, cream)

    def shop(a, b, n):
        front.box(a, b, 0, 0.48, -0.36, -0.045, shadow)
        front.box(a, b, 0.43, 0.52, -0.05, 0.065, trim)
        front.window(a, b, 0.52, 2.54, -0.15, frame, glass, n, 1)
        front.window(a, b, 2.54, 3.15, -0.145, frame, '365367', n * 2, 1)

    def entry(a, b, n):
        front.box(a, b, 0, 0.1, -0.36, 0.075, trim)
        front.window(a, b, 0.1, 2.51, -0.33, frame, '192F3A', n, 1)
        front.window(a, b, 2.51, 3.15, -0.32, frame, glass, n * 2, 1)
        for x in [a, b - 0.055]:
            front.box(x, x + 0.055, 0.1, 3.15, -0.35, 0.01, frame)
        for i in range(n):
            x = a + (i + 0.8) * (b - a) / n
            front.box(x, x + 0.035, 0.87, 1.35, -0.23, -0.16, 'D5AA60')
    entry(0.25, 1.39, 1)
    shop(1.61, 3.44, 2)
    shop(3.73, 7.03, 3)
    entry(7.34, 8.54, 1)
    shop(8.54, 10.07, 1)
    shop(10.34, 11.63, 1)
    entry(11.63, 12.68, 1)
    shop(12.68, 13.54, 1)
    shop(13.93, 16.94, 3)
    entry(16.94, 18.29, 1)
    for a, b, c, d, n in [(9.83, 13.62, '39765E', '336B56', 7), (13.65, W, 'A44853', '713744', 24)]:
        for i in range(n):
            l = a + (b - a) * i / n
            r = a + (b - a) * (i + 1) / n
            k = c if i % 2 == 0 else d
            front.poly([(l, 3.13, 0.16), (r, 3.13, 0.16), (r, 2.62, 1.02), (l, 2.62, 1.02)], k)
            front.box(l, r, 2.43, 2.62, 0.97, 1.02, k)
            if a > 13:
                front.extrude([(l, 2.43), ((l + r) / 2, 2.34), (r, 2.43)], 0.98, 1.025, k)
            else:
                front.beam((l, 3.14, 0.16), (l, 2.63, 1.02), 0.033, '254D42')
    for x in [1.52, 7.19]:
        front.box(x - 0.04, x + 0.04, 2.88, 2.96, 0.04, 0.94, frame)
        front.box(x - 0.075, x + 0.075, 2.22, 2.84, 0.31, 0.91, '84494A')
        front.box(x - 0.085, x + 0.085, 2.24, 2.3, 0.3, 0.92, 'D8AB6A')


def east_394(front, W, D, H):
    wall = 'A9AD8B'
    trim = 'F1E3BD'
    lit = 'FFF0CD'
    shadow = '74795E'
    glass = '294653'
    deep = '182F39'
    green = '17664E'
    wood = '85583C'
    front.box(0, W, 0, 8.98, -D, -0.57, wall)
    front.box(0, W, 3.79, 8.98, -0.57, 0, wall)
    a = (0, 8.98, 0.04)
    b = (W, 8.98, 0.04)
    c = (W, 8.98, -D)
    d = (0, 8.98, -D)
    p = (W * 0.44, H, -D * 0.48)
    q = (W * 0.56, H, -D * 0.48)
    front.poly([a, b, q, p], '555954')
    front.poly([b, c, q], '454B48')
    front.poly([c, d, p, q], '59605A')
    front.poly([d, a, p], '484E49')
    for i in range(25):
        y = 3.94 + i * 0.193
        front.box(0.02, W - 0.02, y, y + 0.024, 0, 0.023, '858B70')
    for x in [0, 4.09, 8.88, W - 0.2]:
        front.box(x, x + 0.2, 3.79, 8.65, 0.024, 0.085, 'BFC09B')
    for y, h, z, c in [(3.61, 0.15, 0.25, shadow), (3.76, 0.15, 0.36, trim), (3.91, 0.1, 0.41, lit), (4.01, 0.14, 0.19, shadow), (4.15, 0.09, 0.23, trim), (8.18, 0.12, 0.13, shadow), (8.3, 0.13, 0.23, trim), (8.43, 0.19, 0.19, shadow), (8.62, 0.14, 0.34, trim), (8.76, 0.11, 0.43, lit), (8.87, 0.12, 0.3, trim)]:
        front.box(0, W, y, y + h, 0, z, c)
    for i in range(23):
        x = 0.16 + i * 0.803
        for y in [3.45, 8.15]:
            front.box(x, x + 0.135, y, y + 0.45, 0.08, 0.255, trim)
            front.box(x - 0.045, x + 0.18, y + 0.32, y + 0.45, 0.255, 0.34, lit)
            front.extrude([(x, y + 0.05), (x + 0.135, y + 0.05), (x + 0.135, y + 0.3), (x, y + 0.3)], 0.255, 0.285, 'C5B58D')
    for x in [1.01, 2.76, 5.42, 7.11, 9.93, 11.69, 13.46, 15.23]:
        w = 1.04
        y = 4.91
        front.box(x - 0.12, x + w + 0.12, y - 0.13, 7.74, 0.026, 0.073, shadow)
        front.window(x, x + w, y, 7.42, 0.075, trim, glass, 1, 2)
        front.panel(x + 0.095, x + w - 0.095, y + 0.12, 6.08, 0.168, '78847F')
        for j in range(5):
            t = x + 0.13 + j * 0.16
            front.panel(t, t + 0.045, y + 0.15, 6.04, 0.171, '929B8D')
        front.box(x + 0.49, x + 0.55, 6.23, 7.39, 0.17, 0.19, trim)
        for a in [x - 0.095, x + w]:
            front.box(a, a + 0.095, y - 0.03, 7.54, 0.075, 0.19, lit)
            front.box(a - 0.035, a + 0.13, 7.28, 7.53, 0.19, 0.24, 'D3C59E')
        front.box(x - 0.16, x + w + 0.16, y - 0.12, y + 0.015, 0.07, 0.26, trim)
        front.box(x - 0.1, x + w + 0.1, y - 0.2, y - 0.12, 0.07, 0.16, shadow)
        front.box(x - 0.15, x + w + 0.15, 7.47, 7.61, 0.08, 0.25, trim)
        front.box(x - 0.21, x + w + 0.21, 7.61, 7.7, 0.06, 0.29, lit)
    for a, b in [(0, 3.74), (5.57, 9.02), (9.16, 10.36), (11.54, 15.96)]:
        front.box(a, b, 0, 3.65, -0.57, -0.065, wall)
        front.box(a, b, 0, 0.22, -0.065, 0.09, shadow)
        n = 2 if b - a > 2 else 1
        for i in range(n):
            x = a + 0.1 + i * (b - a - 0.2) / n
            r = a + 0.1 + (i + 1) * (b - a - 0.2) / n
            front.window(x, r - 0.035, 0.73, 3.12, -0.055, trim, glass, 1, 1)
            if a > 9:
                front.panel(x + 0.09, r - 0.125, 0.84, 2.43, 0.039, '526362')
                front.box(x + 0.1, r - 0.13, 2.33, 2.4, 0.04, 0.08, 'D5B477')
            front.box(x, r - 0.035, 2.48, 2.56, 0.04, 0.095, trim)
            front.box(x, r - 0.035, 0.61, 0.75, -0.04, 0.13, lit)
            front.box(x + 0.055, r - 0.09, 0.25, 0.56, -0.06, 0.006, 'C2BF9E')
        front.box(a, b, 3.13, 3.54, -0.06, 0.08, '757957')
    for x in [0.04, 3.66, 5.44, 8.92, 11.5, 15.89, 17.86]:
        front.box(x, x + 0.22, 0, 3.73, -0.57, 0.15, trim)
        front.box(x - 0.045, x + 0.265, 0, 0.32, 0.15, 0.22, 'D1C3A1')
        front.box(x - 0.05, x + 0.27, 3.32, 3.64, 0.15, 0.24, lit)
    for a, b in [(3.88, 5.44), (10.36, 11.5), (16.11, 17.86)]:
        front.panel(a, b, 0, 3.6, -0.56, '514A38')
        front.window(a + 0.09, b - 0.09, 0.18, 2.72, -0.545, wood, deep, 2, 1)
        front.window(a + 0.09, b - 0.09, 2.76, 3.31, -0.545, trim, 'B39151', 2, 1)
        front.box(a, b, 0, 0.12, -0.56, 0.25, 'BD9975')
        front.box(a + 0.04, b - 0.04, 0.12, 0.2, -0.56, 0.05, 'E1BF91')
        front.box((a + b) / 2 + 0.06, (a + b) / 2 + 0.11, 1.01, 1.38, -0.45, -0.36, 'E6BE74')
    for a, b in [(0.17, 3.61), (5.71, 8.91)]:
        front.poly([(a, 3.21, 0.12), (b, 3.21, 0.12), (b, 2.77, 0.88), (a, 2.77, 0.88)], green)
        front.box(a, b, 2.48, 2.78, 0.835, 0.9, '125740')
        front.box(a, b, 2.48, 2.52, 0.9, 0.935, '387E60')
        for x in [a, b]:
            front.poly([(x, 3.21, 0.12), (x, 2.77, 0.88), (x, 2.55, 0.88), (x, 2.55, 0.12)], '104936')
        front.box(a, b, 3.18, 3.26, 0.08, 0.18, '398663')
    front.box(9.23, 15.86, 3.04, 3.46, 0.09, 0.19, '737C60')
    front.box(12.06, 13.45, 1.85, 2.32, 0.05, 0.12, 'A13F40')
    front.panel(12.14, 13.37, 1.92, 2.25, 0.125, 'E39A55')
    front.box(14.2, 14.3, 3.3, 3.42, 0.13, 0.94, '4B493B')
    front.box(14.17, 14.33, 2.6, 3.3, 0.39, 0.88, green)
