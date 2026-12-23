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
};

/** `from` and `to` are level: the camera's height, then where it looks (x, z). `across` is the view's width in degrees. */
const VIEWS = {
  downtown: { from: [-0.055, 0.007, 0.225], to: [-0.105, 0.315], across: 50, focus: [-0.11, 0.3] },
  southBeach: { from: [-0.055, 0.012, 0.43], to: [-0.09, 0.3], across: 50, focus: [-0.1, 0.32] },
  goldenGate: { from: [-0.19, 0.008, 0.18], to: [-0.315, 0.215], across: 36, focus: [-0.3, 0.22] },
  alcatraz: { from: [-0.11, 0.012, 0.19], to: [-0.315, 0.215], across: 26, focus: [-0.3, 0.22] },
  oakland: { from: [0.075, 0.006, 0.31], to: [0.12, 0.295], across: 50, focus: [0.12, 0.3] },
  marin: { from: [-0.13, 0.014, 0.16], to: [-0.5, -0.09], across: 38, focus: [-0.3, 0.02], shadow: 0.25 },
  wide: { from: [-0.03, 0.009, 0.44], to: [-0.1, 0.32], across: 50, focus: [-0.1, 0.32] },
};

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
const WINDOW = { frame: "window", x: 400, y: 600, width: 2080, crop: [401, 249, 2078, 1302] };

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
    view: VIEWS.goldenGate,
    words: [title("Live boats\nfor SF Bay\nFerry.")],
    devices: [inHand("07-live-boats")],
  },
  "iphone-6-everywhere": {
    ...phone,
    light: "day",
    view: VIEWS.wide,
    words: [title("On your wrist\nand in your\nmenu bar.")],
    devices: [
      { shot: "mac/02-window.png", frame: "window", x: 110, y: 1330, width: 2000, crop: [400, 262, 2080, 1300] },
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
  // App Store search results: 3:2, everything that matters inside 2168 x 1030 at (836, 765).
  search: {
    w: 3840,
    h: 2560,
    horizon: 0.69,
    light: "day",
    view: { ...VIEWS.wide, across: 60 },
    words: [{ text: "Know when\nto leave for\nyour SF ferry.", color: INK, x: 846, y: 766, size: 176, width: 1300 }, operators(852, 1322, 38, PAIRS), credit(3420, 2480, 40)],
    devices: [{ shot: "iphone/01-answer.png", frame: "phone", x: 2090, y: 240, width: 960 }],
  },
  // App Store product page header: 21:9, the subject inside 1646 x 661 at (1097, 493).
  header: {
    w: 3840,
    h: 1646,
    horizon: 0.46,
    light: "day",
    view: { ...VIEWS.wide, across: 60, boats: [{ x: -0.071, z: 0.369, size: 0.016, turn: 2.1 }] },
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
    devices: [{ shot: "android/01-answer.png", frame: "phone", x: 640, y: 40, width: 290, island: false }],
  },
};
