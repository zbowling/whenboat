// live-map/sun.json: where the sun stands over the Bay, which lights the 3D map.
//
// Hand-written, like everything build.mjs emits. The times are the U.S. Naval
// Observatory's for 37.85 N, 122.35 W (aa.usno.navy.mil/data/RS_OneDay), to
// the minute. Its rise and set have the sun's center 0.833 degrees below the
// horizon, and its civil twilight 6 degrees.

const DAYS = [
  { day: "2026-03-20", set: "02:21", end: "02:47", begin: "13:46", rise: "14:13", transit: "20:17" },
  { day: "2026-06-21", set: "03:35", end: "04:06", begin: "12:16", rise: "12:48", transit: "20:11" },
  { day: "2026-12-26", set: "00:56", end: "01:26", begin: "14:54", rise: "15:24", transit: "20:10" },
];

/** The sun for each choice of `Light on the 3D map`, whatever the time: low in the east, high, just set in the west, and deep in the night. */
const LIGHTS = [
  { id: "dawn", height: 3, way: 95 },
  { id: "day", height: 40, way: 160 },
  { id: "dusk", height: -4, way: 265 },
  { id: "night", height: -14, way: 0 },
];

export function liveSunFixtures() {
  return {
    description:
      "sunAt(at): the sun's height over the middle of the Bay and its direction from north, in degrees. `height` holds within 0.25 degrees: the published times are whole minutes, in which the sun climbs up to 0.2. `way` holds within 2 degrees, since a high sun swings about a degree a minute. `lights`: sunFor(id, any instant), exactly; `auto` is sunAt.",
    lights: LIGHTS,
    cases: DAYS.flatMap(({ day, ...times }) => [
      { id: `${day}-set`, at: `${day}T${times.set}:00Z`, height: -0.833 },
      { id: `${day}-dusk`, at: `${day}T${times.end}:00Z`, height: -6 },
      { id: `${day}-dawn`, at: `${day}T${times.begin}:00Z`, height: -6 },
      { id: `${day}-rise`, at: `${day}T${times.rise}:00Z`, height: -0.833 },
      { id: `${day}-noon`, at: `${day}T${times.transit}:00Z`, way: 180 },
    ]),
  };
}
