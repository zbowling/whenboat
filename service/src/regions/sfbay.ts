import type { RegionConfig } from "./types.ts";

// SF Bay Ferry (WETA). Facts verified against the operator feed on 2026-12-05
// unless marked UNVERIFIED. Terminal names are WhenBoat's curated display names.
export const sfbay: RegionConfig = {
  id: "sfbay",
  name: "San Francisco Bay",
  timeZone: "America/Los_Angeles",
  realtime: {
    pollSeconds: 180,
    serviceHours: { start: 5 * 60, end: 24 * 60 + 30 },
  },
  sources: [
    {
      id: "sfbayferry",
      versionPrefix: "sb",
      name: "San Francisco Bay Ferry",
      url: "https://sanfranciscobayferry.com",
      attribution: "Timetable data from San Francisco Bay Ferry.",
      // UNVERIFIED: Mobility Database lists ODC-By; not confirmed on the operator site.
      license: { name: "ODC-By-1.0", url: "https://opendatacommons.org/licenses/by/1-0/", verified: false },
      feed: { url: "https://gtfs.sanfranciscobayferry.com/gtfs.zip", maxBytes: 5 * 1024 * 1024 },
      // UNVERIFIED: Transitland reports 511 operator id "SB" for SF Bay Ferry.
      realtime: { provider: "511", operatorId: "SB", verified: false },
      terminals: {
        "7201": { slug: "sf-ferry-building", name: "San Francisco Ferry Building", shortName: "San Francisco" },
        "7205": {
          slug: "south-san-francisco",
          name: "South San Francisco Ferry Terminal",
          shortName: "South San Francisco",
        },
        "7206": { slug: "harbor-bay", name: "Harbor Bay Ferry Terminal", shortName: "Harbor Bay" },
        "7207": {
          slug: "alameda-seaplane",
          name: "Alameda Seaplane Lagoon Ferry Terminal",
          shortName: "Alameda Seaplane",
        },
        "7208": {
          slug: "main-street-alameda",
          name: "Main Street Alameda Ferry Terminal",
          shortName: "Main Street Alameda",
        },
        "7209": { slug: "oakland", name: "Oakland Ferry Terminal", shortName: "Oakland" },
        "7210": { slug: "pier-41", name: "Pier 41 Ferry Terminal", shortName: "Pier 41" },
        "7211": { slug: "richmond", name: "Richmond Ferry Terminal", shortName: "Richmond" },
        "7212": { slug: "vallejo", name: "Vallejo Ferry Terminal", shortName: "Vallejo" },
        "7213": { slug: "mare-island", name: "Mare Island Ferry Terminal", shortName: "Mare Island" },
        "7214": { slug: "pier-48", name: "Pier 48 Ferry Landing", shortName: "Pier 48" },
        "7215": {
          slug: "jack-london-water-shuttle",
          name: "Jack London Square Water Shuttle Dock",
          shortName: "Jack London Water Shuttle",
        },
        "7216": { slug: "alameda-bohol-circle", name: "Alameda Bohol Circle Dock", shortName: "Alameda Bohol Circle" },
      },
      // Pinned exactly by fixtures/stay-aboard/cases.json `config`. Add a junction
      // only with a published table that shows the run as one boat.
      stayAboard: {
        maxLayoverMinutes: 15,
        junctions: [
          {
            routeId: "11114",
            terminal: "main-street-alameda",
            checked: "2026-12-06",
            evidence:
              "sfbayferry.com Oakland & Alameda weekend eastbound table: SF 9:20 → Main Street Alameda 9:40 → Oakland 9:55 is one boat",
          },
        ],
      },
    },
  ],
  replacements: {},
};
