// Every store graphic: its size, its view of the bay, its words and its
// screenshots. Bay units: +x is east, +z is south, y is up.

export const INK = "#0B2545";
const PAPER = "#FFFFFF";

/** The light over the bay. `sky` runs from the top (0) to the horizon (1), where it meets `haze`. */
export const LIGHT = {
  day: {
    sky: [["#7cc4f4", 0], ["#b5dffb", 0.6], ["#e2f3fe", 1]],
    haze: "#e2f3fe",
    sea: "#2b93cf",
    sun: 0xfff3dd,
    sunPower: 2.1,
    from: [0.7, 1.1, 0.5],
    above: 0xf1faff,
    below: 0xbbd4f4,
    fill: 1.85,
  },
  night: {
    sky: [["#07152b", 0], ["#14315f", 0.6], ["#4a6396", 0.85], ["#e79f7c", 1]],
    haze: "#e79f7c",
    sea: "#12345f",
    sun: 0xffb98a,
    sunPower: 1.5,
    from: [-1.1, 0.5, 0.35],
    above: 0x7f9fd6,
    below: 0x24406e,
    fill: 1.15,
  },
  // Woodstock's own two: brighter on the boat, which is the one yellow thing in the picture.
  noon: {
    sky: [["#7cc4f4", 0], ["#b5dffb", 0.6], ["#e2f3fe", 1]],
    haze: "#e2f3fe",
    sea: "#2b93cf",
    sun: 0xfff3dd,
    sunPower: 2.6,
    from: [-0.7, 0.8, 0.9],
    above: 0xf1faff,
    below: 0xd8e4f0,
    fill: 2.1,
  },
  dusk: {
    sky: [["#0b1626", 0], ["#14305a", 0.6], ["#4a6396", 0.85], ["#e79f7c", 1]],
    haze: "#e79f7c",
    sea: "#12345f",
    sun: 0xffd9a8,
    sunPower: 2.6,
    from: [0.9, 0.5, 0.8],
    above: 0xd3d8ea,
    below: 0x7d8aa8,
    fill: 1.7,
  },
};

/** `from` and `to` are level: the camera's height, then where it looks (x, z). `across` is the view's width in degrees. */
const VIEWS = {
  downtown: { from: [-0.055, 0.007, 0.229], to: [-0.105, 0.315], across: 50, focus: [-0.11, 0.3] },
  southBeach: { from: [-0.055, 0.012, 0.43], to: [-0.09, 0.3], across: 50, focus: [-0.1, 0.32] },
  goldenGate: { from: [-0.19, 0.008, 0.18], to: [-0.315, 0.215], across: 36, focus: [-0.3, 0.22] },
  alcatraz: { from: [-0.11, 0.012, 0.19], to: [-0.315, 0.215], across: 26, focus: [-0.3, 0.22] },
  oakland: { from: [0.075, 0.006, 0.31], to: [0.12, 0.295], across: 50, focus: [0.12, 0.3] },
  marin: { from: [-0.13, 0.014, 0.16], to: [-0.5, -0.09], across: 38, focus: [-0.3, 0.02], shadow: 0.25 },
  wide: { from: [-0.03, 0.009, 0.44], to: [-0.1, 0.32], across: 50, focus: [-0.1, 0.32] },
};

/**
 * The same bay as the web map draws it, for a piece with no `light` of its own: `hour` is the time of a June day, and
 * shadows fall within `shadow` of `focus`. The boats are larger than life, so that they show in a small picture.
 */
const SCAN = {
  skyline: {
    scan: true, hour: 9.5, across: 62, shadow: 0.06,
    from: [-0.0976, 0.0011, 0.2379], to: [-0.1086, 0.3013], focus: [-0.1025, 0.2781],
    boats: [{ x: -0.0983, z: 0.2499, size: 0.0031, turn: 0.75 }],
  },
  skylineLeft: {
    scan: true, hour: 9.5, across: 84, shadow: 0.06,
    from: [-0.0976, 0.0017, 0.2379], to: [-0.1255, 0.3013], focus: [-0.1025, 0.2781],
    boats: [{ x: -0.099, z: 0.2488, size: 0.0031, turn: 0.75 }],
  },
  estuary: {
    scan: true, hour: 8.5, across: 50, shadow: 0.01, near: 0.0001,
    from: [0.1765, 0.0005, 0.2997], to: [0.16, 0.3035], focus: [0.1734, 0.3002],
    boats: [{ model: "woodstock", x: 0.17345, z: 0.3004, size: 0.0012, turn: 0.4 }],
  },
  estuaryLeft: {
    scan: true, hour: 8.5, across: 50, shadow: 0.01, near: 0.0001,
    from: [0.1765, 0.0005, 0.2997], to: [0.16, 0.3035], focus: [0.1734, 0.3002],
    boats: [{ model: "woodstock", x: 0.17285, z: 0.3013, size: 0.0012, turn: 0.4 }],
  },
};

/** iPhone Duo, open and upright: a band of the Bay shows between the words and the phone. */
const open = { w: 2007, h: 2853, horizon: 0.32 };
const unfolded = (shot, y = 980) => ({ shot: `${shot}.png`, frame: "duo", x: 154, y, width: 1700 });
/** On its side, in the sky over the Bay. */
const sideways = (shot) => ({ shot: `${shot}.png`, frame: "duoSide", x: 74, y: 600, width: 1860 });
const DUO = {
  downtown: { ...SCAN.skyline, across: 66, boats: [{ x: -0.0985, z: 0.2504, size: 0.0031, turn: 0.75 }] },
  overCity: { ...SCAN.skyline, from: [-0.0976, 0.0017, 0.2379], across: 52, boats: [{ x: -0.0993, z: 0.2475, size: 0.0031, turn: 0.75 }] },
  goldenGate: { scan: true, hour: 9.5, across: 46, shadow: 0.1, from: [-0.235, 0.003, 0.195], to: [-0.315, 0.215], focus: [-0.3, 0.212] },
  bridge: { scan: true, hour: 9.5, across: 58, shadow: 0.08, from: [-0.06, 0.003, 0.355], to: [-0.086, 0.29], focus: [-0.09, 0.3] },
  marin: { scan: true, hour: 9.5, across: 50, shadow: 0.12, from: [-0.2, 0.004, 0.16], to: [-0.3, 0.09], focus: [-0.28, 0.1] },
  alcatraz: { scan: true, hour: 9.5, across: 44, shadow: 0.06, from: [-0.13, 0.003, 0.2], to: [-0.178, 0.195], focus: [-0.175, 0.195] },
};
const afloat = (view, hour = 8.5) => ({ ...view, scan: true, hour, shadow: 0.01, near: 0.0001 });

/** The map's credit, small, for a picture that stands alone. */
const credit = (x, y, size, color = PAPER) => ({ text: "© OpenStreetMap", color, x, y, size, width: 600 });

/** Every operator in the timetable, under a headline about the ferries. */
const operators = (x, y, size, lines, color = INK) => ({
  text: lines.map((line) => line.join(" · ")).join("\n"), color, x, y, size, width: 2700, lineHeight: 1.3, spacing: -0.01,
});
const [BAY, GATE, TREASURE, ANGEL] = ["San Francisco Bay Ferry", "Golden Gate Ferry", "Treasure Island Ferry", "Angel Island Tiburon Ferry"];
const PAIRS = [[BAY, GATE], [TREASURE, ANGEL]];

const phone = { w: 1320, h: 2868, horizon: 0.385 };
const title = (text, color = INK) => ({ text, color, x: 90, y: 150, size: 168, width: 1220 });
const inHand = (shot, y = 1250) => ({ shot: `iphone/${shot}.png`, frame: "phone", x: 130, y, width: 1060 });

const tablet = { w: 2048, h: 2732, horizon: 0.31 };
const desktop = { w: 2880, h: 1800, horizon: 0.29 };
const heading = (text, color = INK) => ({ text, color, x: 130, y: 130, size: 164, width: 2700 });
const onDesk = (shot) => ({ shot: `ipad/${shot}.png`, frame: "tablet", x: 164, y: 930, width: 1720 });
const WINDOW = { frame: "window", x: 400, y: 616, width: 2080, crop: [401, 249, 2078, 1302] };

// Woodstock by WhenBoat: the shuttle's own boat, on the estuary between its two docks.
const NAVY = "#0B1626";
const CREAM = "#F3EEE3";
const estuary = (from, to, boat, across = 50) => ({
  from: [from[0], 0.0005, from[1]],
  to,
  across,
  focus: [boat[0], boat[1]],
  shadow: 0.006,
  near: 0.0002,
  boats: [{ model: "woodstock", x: boat[0], y: 0, z: boat[1], turn: boat[2], size: 0.0012 }],
});
const ESTUARY = {
  west: estuary([0.1765, 0.2997], [0.16057, 0.30405], [0.17419, 0.30035, 0.4]),
  westAway: estuary([0.1775, 0.3], [0.16072, 0.30516], [0.17479, 0.3005, 0.95]),
  east: estuary([0.1725, 0.2997], [0.19, 0.2997], [0.175, 0.2997, 0.4]),
  westHome: estuary([0.1765, 0.2997], [0.16057, 0.30405], [0.17412, 0.30048, 2.75]),
  westFar: estuary([0.1765, 0.2997], [0.16057, 0.30405], [0.17244, 0.30078, 0.4]),
  westLeft: estuary([0.1765, 0.2997], [0.16, 0.2992], [0.1722, 0.30012, 0.4]),
  westMiddle: estuary([0.1765, 0.2997], [0.16, 0.2992], [0.1732, 0.29965, 0.4]),
  awayFar: estuary([0.1775, 0.3], [0.16072, 0.30516], [0.17357, 0.30095, 2.75]),
  eastFar: estuary([0.1725, 0.2997], [0.19, 0.2997], [0.1767, 0.2997, 0.4]),
  oakland: estuary([0.1738, 0.3012], [0.1765, 0.2965], [0.1751, 0.2991, 1.25]),
};
const shuttle = (x, y, size, color) => ({ ...operators(x, y, size, [["Oakland–Alameda Water Shuttle"]], color) });
const aboard = (shot, y = 1390) => ({ ...inHand(shot, y), shot: `woodstock/iphone/${shot}.png` });
const onDeck = (shot) => ({ ...onDesk(shot), shot: `woodstock/ipad/${shot}.png`, y: 1200 });
const quay = { ...phone, horizon: 0.345 };

export const PIECES = {
  "iphone-1-leave": {
    ...phone,
    light: "day",
    view: VIEWS.downtown,
    words: [title("Know when\nto leave for\nyour SF ferry."), operators(96, 680, 46, PAIRS)],
    devices: [inHand("01-answer")],
  },
  "iphone-2-timetable": {
    ...phone,
    light: "day",
    view: VIEWS.marin,
    words: [title("Every sailing,\nwith its own\nleave time.")],
    devices: [inHand("05-timetable")],
  },
  "iphone-3-horn": {
    ...phone,
    light: "night",
    view: VIEWS.southBeach,
    words: [title("A boat horn\nbefore you\nneed to go.", PAPER)],
    devices: [
      // Wide enough that the shot's own countdown falls below the edge: the card shows it larger.
      { ...inHand("04-lock-screen"), x: 95, width: 1130 },
      { shot: "iphone/04-lock-screen.png", frame: "card", x: 50, y: 2110, width: 1220, crop: [43, 1982, 1234, 474] },
    ],
  },
  "iphone-4-getting-there": {
    ...phone,
    light: "day",
    view: VIEWS.oakland,
    words: [title("Walk, bike or\ndrive. It does\nthe math.")],
    devices: [inHand("02-mode-picker")],
  },
  "iphone-5-live-boats": {
    ...phone,
    light: "day",
    view: { ...VIEWS.goldenGate, across: 29 },
    words: [title("See the boats\nlive on a\n3D map.")],
    devices: [inHand("07-live-boats")],
  },
  "iphone-6-everywhere": {
    ...phone,
    light: "day",
    view: VIEWS.wide,
    words: [title("On your wrist\nand in your\nmenu bar.")],
    devices: [
      { shot: "mac/02-window.png", frame: "window", x: -500, y: 1330, width: 2000, crop: [400, 262, 2080, 1300] },
      { shot: "watch/02-larkspur-to-sf.png", frame: "watch", x: 560, y: 1960, width: 700 },
    ],
  },
  "iphone-7-offline": {
    ...phone,
    light: "night",
    view: VIEWS.goldenGate,
    words: [title("Works offline.\nNo account.\nNo ads.", PAPER)],
    devices: [inHand("06-dark")],
  },
  "ipad-1-leave": {
    ...tablet,
    light: "day",
    view: { ...VIEWS.wide, across: 56 },
    words: [heading("Know when to leave\nfor your SF ferry."), operators(138, 480, 58, PAIRS)],
    devices: [onDesk("01-answer")],
  },
  "ipad-2-horn": {
    ...tablet,
    light: "day",
    view: VIEWS.goldenGate,
    words: [heading("A boat horn before\nyou need to go.")],
    devices: [onDesk("03-reminder")],
  },
  "ipad-3-offline": {
    ...tablet,
    light: "night",
    view: { ...VIEWS.southBeach, across: 60 },
    words: [heading("Works offline.\nNo account. No ads.", PAPER)],
    devices: [onDesk("04-dark")],
  },
  "mac-1-window": {
    ...desktop,
    light: "day",
    view: { ...VIEWS.wide, across: 80 },
    words: [{ ...heading("Know when to leave for your SF ferry."), y: 92, size: 140 }, operators(138, 246, 52, [[BAY, GATE, TREASURE, ANGEL]])],
    devices: [{ shot: "mac/02-window.png", ...WINDOW }],
  },
  "mac-2-window-dark": {
    ...desktop,
    light: "night",
    view: { ...VIEWS.goldenGate, across: 90 },
    words: [{ ...heading("Works offline. No account. No ads.", PAPER), y: 92, size: 140 }],
    devices: [{ shot: "mac/03-window-dark.png", ...WINDOW }],
  },
  "mac-3-live-boats": {
    ...desktop,
    light: "day",
    view: { ...VIEWS.goldenGate, across: 90 },
    words: [{ ...heading("See the boats live on a 3D map."), y: 92, size: 140 }, credit(2510, 1732, 38)],
    devices: [{ shot: "mac/04-map.png", ...WINDOW }],
  },
  "mac-4-arrive-by": {
    ...desktop,
    light: "day",
    view: { ...VIEWS.marin, across: 80 },
    words: [{ ...heading("Say when you need to be there."), y: 92, size: 140 }],
    devices: [{ shot: "mac/05-arrive-by.png", ...WINDOW }],
  },
  // App Store search results: 3:2, everything that matters inside 2168 x 1030 at (836, 765).
  search: {
    w: 3840,
    h: 2560,
    horizon: 0.69,
    view: SCAN.skylineLeft,
    words: [{ text: "Know when\nto leave for\nyour SF ferry.", color: INK, x: 846, y: 766, size: 176, width: 1300 }, operators(852, 1322, 46, PAIRS), credit(3420, 2480, 40)],
    devices: [{ shot: "iphone/01-answer.png", frame: "phone", x: 2090, y: 240, width: 960 }],
  },
  // App Store product page header: 21:9, the subject inside 1646 x 661 at (1097, 493).
  header: {
    w: 3840,
    h: 1646,
    horizon: 0.46,
    view: SCAN.skyline,
    words: [credit(3420, 1566, 40)],
  },
  // Google Play feature graphic.
  "play-feature": {
    w: 1024,
    h: 500,
    horizon: 0.72,
    light: "day",
    view: { ...VIEWS.wide, across: 60 },
    words: [{ text: "Know when\nto leave for\nyour SF ferry.", color: INK, x: 56, y: 46, size: 66, width: 560 }, operators(59, 256, 17, PAIRS), credit(16, 478, 12, INK)],
    devices: [{ shot: "android/01-answer.png", frame: "android", x: 640, y: 40, width: 290 }],
  },
  "duo-1-leave": {
    ...open,
    horizon: 0.305,
    view: DUO.downtown,
    words: [heading("Know when to leave\nfor your SF ferry."), operators(138, 470, 56, PAIRS)],
    devices: [unfolded("duo/01-answer-upright", 1070)],
  },
  "duo-2-live-boats": {
    ...open,
    horizon: 0.83,
    view: DUO.overCity,
    words: [heading("See the boats live\non a big 3D map."), credit(1600, 2785, 38)],
    devices: [sideways("duo/04-live-boats-side")],
  },
  "duo-3-arrive-by": {
    ...open,
    view: DUO.bridge,
    words: [heading("Say when you\nneed to be there.")],
    devices: [unfolded("duo/02-arrive-by-upright")],
  },
  "duo-4-timetable": {
    ...open,
    view: DUO.goldenGate,
    words: [heading("Every sailing, with\nits own leave time.")],
    devices: [unfolded("duo/03-timetable-upright")],
  },
  "duo-5-folded": {
    ...open,
    view: DUO.alcatraz,
    words: [heading("Just as quick\nwhen it’s folded.")],
    devices: [{ shot: "duo/06-outer-answer.png", frame: "duoOuter", x: 354, y: 980, width: 1300 }],
  },
  "duo-6-offline": {
    ...open,
    view: DUO.marin,
    words: [heading("Works offline.\nNo account. No ads.")],
    devices: [unfolded("duo/05-dark-upright")],
  },
  "woodstock-iphone-1-leave": {
    ...quay,
    light: "dusk",
    view: ESTUARY.west,
    words: [title("Know when\nto head to\nthe dock.", CREAM), shuttle(96, 672, 58, CREAM)],
    devices: [aboard("01-towards-oakland")],
  },
  "woodstock-iphone-2-live-boats": {
    ...quay,
    light: "noon",
    view: ESTUARY.oakland,
    words: [title("See where\nthe yellow\nboat is.", NAVY)],
    // Smaller, so the boat's own row shows whole.
    devices: [{ ...aboard("05-live-boats", 1370), x: 180, width: 960 }],
  },
  "woodstock-iphone-3-timetable": {
    ...quay,
    light: "noon",
    view: ESTUARY.east,
    words: [title("Miss one?\nThe next is\nright there.", NAVY)],
    devices: [aboard("03-timetable")],
  },
  "woodstock-iphone-4-horn": {
    ...quay,
    light: "dusk",
    view: ESTUARY.westAway,
    words: [title("A boat horn\nbefore you\nneed to go.", CREAM)],
    devices: [aboard("02-reminder")],
  },
  "woodstock-iphone-5-widgets": {
    ...quay,
    light: "noon",
    view: ESTUARY.west,
    words: [title("On your\nHome Screen,\ntoo.", NAVY)],
    devices: [aboard("06-widgets")],
  },
  "woodstock-iphone-6-offline": {
    ...quay,
    light: "dusk",
    view: ESTUARY.westHome,
    words: [title("Works offline.\nNo account.\nNo ads.", CREAM)],
    devices: [aboard("04-dark")],
  },
  "woodstock-ipad-1-leave": {
    ...tablet,
    light: "dusk",
    view: ESTUARY.westFar,
    words: [heading("Know when to\nhead to the dock.", CREAM), shuttle(138, 480, 66, CREAM)],
    devices: [onDeck("01-towards-oakland")],
  },
  "woodstock-ipad-2-horn": {
    ...tablet,
    light: "noon",
    view: ESTUARY.eastFar,
    words: [heading("A boat horn before\nyou need to go.", NAVY)],
    devices: [onDeck("02-reminder")],
  },
  "woodstock-ipad-3-offline": {
    ...tablet,
    light: "dusk",
    view: ESTUARY.awayFar,
    words: [heading("Works offline.\nNo account. No ads.", CREAM)],
    devices: [onDeck("03-dark")],
  },
  "woodstock-duo-1-leave": {
    ...open,
    view: afloat(ESTUARY.westFar),
    words: [heading("Know when to\nhead to the dock.", NAVY), shuttle(138, 470, 64, NAVY)],
    devices: [unfolded("woodstock/duo/01-answer-upright", 1120)],
  },
  "woodstock-duo-2-live-boat": {
    ...open,
    horizon: 0.8,
    view: afloat(ESTUARY.west),
    words: [heading("See where the\nyellow boat is.", NAVY), credit(1600, 2785, 38)],
    devices: [sideways("woodstock/duo/03-live-boat-side")],
  },
  "woodstock-duo-3-timetable": {
    ...open,
    view: afloat(ESTUARY.eastFar, 16),
    words: [heading("Miss one? The next\nis right there.", NAVY)],
    devices: [unfolded("woodstock/duo/02-timetable-upright", 1120)],
  },
  "woodstock-duo-4-horn": {
    ...open,
    view: afloat(ESTUARY.awayFar),
    words: [heading("A boat horn before\nyou need to go.", NAVY)],
    devices: [{ ...unfolded("woodstock/duo/04-reminder-upright", 1120), x: 354, width: 1300 }],
  },
  "woodstock-duo-5-offline": {
    ...open,
    view: { ...afloat(ESTUARY.oakland), from: [0.1738, 0.0003, 0.3012], boats: [{ model: "woodstock", x: 0.1753, z: 0.2986, size: 0.0012, turn: 1.25 }] },
    words: [heading("Works offline.\nNo account. No ads.", NAVY)],
    devices: [unfolded("woodstock/duo/05-dark-upright", 1120)],
  },
  "woodstock-search": {
    w: 3840,
    h: 2560,
    horizon: 0.69,
    view: SCAN.estuaryLeft,
    words: [{ text: "Know when\nto head to\nthe dock.", color: NAVY, x: 846, y: 766, size: 176, width: 1300 }, shuttle(852, 1310, 64, NAVY), credit(3420, 2480, 40)],
    devices: [{ shot: "woodstock/iphone/01-towards-oakland.png", frame: "phone", x: 2090, y: 240, width: 960 }],
  },
  "woodstock-header": {
    w: 3840,
    h: 1646,
    horizon: 0.3,
    view: SCAN.estuary,
    words: [credit(3420, 1566, 40)],
  },
  "woodstock-play-feature": {
    w: 1024,
    h: 500,
    horizon: 0.7,
    light: "dusk",
    view: ESTUARY.westLeft,
    words: [{ text: "Know when\nto head to\nthe dock.", color: CREAM, x: 56, y: 32, size: 64, width: 560 }, shuttle(59, 230, 25, CREAM), credit(16, 478, 12)],
    devices: [{ shot: "woodstock/android/01-towards-oakland.png", frame: "android", x: 660, y: 40, width: 290 }],
  },
};
