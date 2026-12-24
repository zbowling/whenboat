// live-map/cases.json: where the Live boats map opens (docs/flows/live-boats.md).
//
// Hand-written, like everything build.mjs emits. The distances in each note
// were worked out by hand at 111,240 m a degree north and 87,840 m a degree
// east. Terminal coordinates are the ones the `/vessels` answer lists.

const TERMINALS = [
  { id: "alameda-bohol-circle", lat: 37.79195, lon: -122.27845 },
  { id: "alameda-seaplane", lat: 37.77717, lon: -122.29832 },
  { id: "jack-london-water-shuttle", lat: 37.79417, lon: -122.27773 },
  { id: "oakland", lat: 37.79509, lon: -122.27976 },
  { id: "richmond", lat: 37.90951, lon: -122.35925 },
  { id: "sf-ferry-building", lat: 37.79476, lon: -122.3922 },
  { id: "vallejo", lat: 38.10012, lon: -122.26263 },
  { id: "weta-alameda", lat: 37.7712, lon: -122.2998, kind: "yard" },
];
const SHUTTLE = TERMINALS.filter((t) => ["alameda-bohol-circle", "jack-london-water-shuttle"].includes(t.id));

const dock = (id, reachKm) => {
  const t = TERMINALS.find((x) => x.id === id);
  return { docks: [id], center: { lat: t.lat, lon: t.lon }, reachKm };
};
const bothDocks = (reachKm) => ({
  docks: SHUTTLE.map((t) => t.id),
  center: { lat: 37.79306, lon: -122.27809 },
  reachKm,
});

export function liveMapFixtures() {
  return {
    description:
      "liveOpening(me, terminals, bothDocks): what the Live boats map opens on when it knows where the rider is, or null for its usual opening (the whole bay, or Woodstock's two docks). `docks` are the closest terminal in a straight line (a tie goes to the lower id), never a yard, or with bothDocks (Woodstock) every terminal given. `center` is the middle of the docks, never the rider: the 2D map loads its tiles around it. `reachKm` is the 2D view's half-width and half-height, the first of 1 (bothDocks only), 2, 4, 8 and 16 km that has the rider within nine tenths of it north to south and east to west; past 16 there is no opening. The 3D map loads nothing for a place, so it frames the docks and the rider themselves.",
    terminals: TERMINALS,
    cases: [
      // 530 m north to south, 509 m east to west.
      { id: "downtown-san-francisco", me: { lat: 37.79, lon: -122.398 }, expect: dock("sf-ferry-building", 2) },
      { id: "at-the-dock", me: { lat: 37.79476, lon: -122.3922 }, expect: dock("sf-ferry-building", 2) },
      // 3,867 m north to south: past nine tenths of 4 km.
      { id: "the-mission", me: { lat: 37.76, lon: -122.42 }, expect: dock("sf-ferry-building", 8) },
      // Oakland is 8,520 m away and Richmond 8,677 m.
      { id: "berkeley-is-nearer-oakland", me: { lat: 37.8715, lon: -122.273 }, expect: dock("oakland", 16) },
      // The shuttle's dock is 213 m away and the ferry's 263 m.
      { id: "jack-london-square", me: { lat: 37.796, lon: -122.277 }, expect: dock("jack-london-water-shuttle", 2) },
      { id: "a-yard-is-no-dock", me: { lat: 37.7712, lon: -122.2998 }, expect: dock("alameda-seaplane", 2) },
      // 14,337 m and 14,448 m north of Vallejo, either side of nine tenths of 16 km.
      { id: "just-in-reach", me: { lat: 38.229, lon: -122.26263 }, expect: dock("vallejo", 16) },
      { id: "just-out-of-reach", me: { lat: 38.23, lon: -122.26263 }, expect: null },
      { id: "san-jose", me: { lat: 37.3387, lon: -121.8853 }, expect: null },
      { id: "no-terminals", me: { lat: 37.79, lon: -122.398 }, terminals: [], expect: null },
      // 327 m north to south of the middle of the docks.
      {
        id: "shuttle-at-jack-london",
        me: { lat: 37.796, lon: -122.277 },
        terminals: SHUTTLE,
        bothDocks: true,
        expect: bothDocks(1),
      },
      // 2,565 m north to south.
      {
        id: "shuttle-from-alameda",
        me: { lat: 37.77, lon: -122.26 },
        terminals: SHUTTLE,
        bothDocks: true,
        expect: bothDocks(4),
      },
      {
        id: "shuttle-out-of-reach",
        me: { lat: 37.3387, lon: -121.8853 },
        terminals: SHUTTLE,
        bothDocks: true,
        expect: null,
      },
    ],
  };
}
