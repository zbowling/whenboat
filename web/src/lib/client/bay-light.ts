// What lights the 3D Bay at an instant: the sun over the Bay, never the viewer's own time zone, and the colors
// between the steps in web/brand/bay/look.json.
import { light as steps } from "../../../brand/bay/look.json";

/** Linear red, green and blue. */
export type Rgb = [number, number, number];

export interface BayLight {
  /** Toward the light: x east, y up, z south. */
  toward: Rgb;
  key: Rgb;
  sky: Rgb;
  ground: Rgb;
  /** The two shades of the mist around the map. */
  mist: [Rgb, Rgb];
  /** The sky well above the horizon. */
  high: Rgb;
  /** From 0 by day to 1 after dark. */
  lamps: number;
}

const RAD = Math.PI / 180;
/** The middle of the table. */
const LAT = 37.85,
  LON = -122.35;
/** After sunset the light comes over the viewer's left shoulder. */
const MOON = [-0.408, 0.816, 0.408] as const;

/** The sun's height and its direction from north, in degrees. Good to about a tenth of a degree. */
export function sunAt(ms: number): { height: number; way: number } {
  const days = ms / 86_400_000 - 10957.5;
  const mean = (357.529 + 0.98560028 * days) * RAD;
  const along = (280.459 + 0.98564736 * days + 1.915 * Math.sin(mean) + 0.02 * Math.sin(2 * mean)) * RAD;
  const tilt = 23.439 * RAD;
  const right = Math.atan2(Math.cos(tilt) * Math.sin(along), Math.cos(along));
  const north = Math.asin(Math.sin(tilt) * Math.sin(along));
  const hour = (280.46062 + 360.98564737 * days + LON) * RAD - right;
  const lat = LAT * RAD;
  const up = Math.sin(lat) * Math.sin(north) + Math.cos(lat) * Math.cos(north) * Math.cos(hour);
  const way = Math.atan2(-Math.sin(hour), Math.tan(north) * Math.cos(lat) - Math.sin(lat) * Math.cos(hour));
  return { height: Math.asin(up) / RAD, way: (way / RAD + 360) % 360 };
}

/** `Light on the 3D map` (Settings): the light of the hour, or one the rider picked. */
export const MAP_LIGHTS = ["auto", "dawn", "day", "dusk", "night"] as const;
export type MapLight = (typeof MAP_LIGHTS)[number];
export const isMapLight = (x: unknown): x is MapLight => (MAP_LIGHTS as readonly unknown[]).includes(x);
const PICKED = {
  dawn: { height: 3, way: 95 },
  day: { height: 40, way: 160 },
  dusk: { height: -4, way: 265 },
  night: { height: -14, way: 0 },
};
/** The sun that lights the map: where it stands now, or where the picked light has it. */
// Flow: docs/flows/live-boats.md#light-the-map
export const sunFor = (light: MapLight, ms: number) => (light === "auto" ? sunAt(ms) : PICKED[light]);

const linear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
/** A color such as `ffcc42`, linear, times a strength. */
export const rgb = (hex: string, by = 1): Rgb =>
  [0, 2, 4].map((i) => linear(parseInt(hex.slice(i, i + 2), 16) / 255) * by) as Rgb;
const mix = (a: Rgb, b: Rgb, t: number) => a.map((x, i) => x + ((b[i] ?? 0) - x) * t) as Rgb;

type Step = (typeof steps)[number];
const colors = (s: Step) => ({
  key: rgb(s.key, s.keyPower),
  sky: rgb(s.sky, s.skyPower),
  ground: rgb(s.ground, s.groundPower),
  mist: [rgb(s.mist), rgb(s.thin)] as [Rgb, Rgb],
  high: rgb(s.high),
  lamps: s.lamps,
});

export function lightAt(ms: number, light: MapLight = "auto"): BayLight {
  const { height, way } = sunFor(light, ms);
  const lower = steps.filter((s) => s.sun <= height);
  const a = lower.at(-1) ?? steps[0];
  const b = steps[lower.length] ?? a;
  if (!a || !b) throw Error("No light in look.json");
  const t = b.sun > a.sun ? (height - a.sun) / (b.sun - a.sun) : 0;
  const [x, y] = [colors(a), colors(b)];
  // The drawn sun stays higher than the real one, so low sun still reaches the ground.
  const drawn = Math.min(60, 24 + Math.max(0, height) * 0.7) * RAD;
  const sun = [Math.sin(way * RAD) * Math.cos(drawn), Math.sin(drawn), -Math.cos(way * RAD) * Math.cos(drawn)];
  const night = Math.min(1, Math.max(0, -height / 8));
  const toward = sun.map((v, i) => v + ((MOON[i] ?? 0) - v) * night) as Rgb;
  const length = Math.hypot(...toward);
  return {
    toward: toward.map((v) => v / length) as Rgb,
    key: mix(x.key, y.key, t),
    sky: mix(x.sky, y.sky, t),
    ground: mix(x.ground, y.ground, t),
    mist: [mix(x.mist[0], y.mist[0], t), mix(x.mist[1], y.mist[1], t)],
    high: mix(x.high, y.high, t),
    lamps: x.lamps + (y.lamps - x.lamps) * t,
  };
}

/** How closed the cloud layer is, from 0 to 1, for how much of the sky is cloud. */
export const overcast = (sky: number) => {
  const t = Math.min(1, Math.max(0, (sky - 0.6) / 0.4));
  return t * t * (3 - 2 * t);
};

/** The light under a cloud layer that is `gray` closed: a weak sun, and an even gray sky. */
export function clouded(l: BayLight, gray: number): BayLight {
  if (gray <= 0) return l;
  const even = (c: Rgb, by: number): Rgb => {
    const y = (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]) * by;
    return mix(c, [y * 0.96, y, y * 1.05], gray);
  };
  return {
    ...l,
    key: even(l.key, 0.22),
    sky: even(l.sky, 1.02),
    ground: even(l.ground, 0.95),
    mist: [even(l.mist[0], 0.9), even(l.mist[1], 0.78)],
    high: mix(l.high, even(l.mist[1], 0.62), gray),
  };
}
