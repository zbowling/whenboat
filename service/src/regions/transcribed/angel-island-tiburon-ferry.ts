// Angel Island Tiburon Ferry (Tiburon, 21 Main Street ↔ Angel Island, Ayala
// Cove), transcribed by hand from the operator's page,
// https://angelislandferry.com/schedule ("Ferry Schedule 2026/2027"), read
// 2026-12-31. The operator publishes no GTFS of its own. The Mobility
// Database's Trillium feed (mdb-595) stopped in 2021, and 511's copy is never
// used. The page prints its schedule by month:
//
//   December 2026 through March 2027:
//     Mondays - Tuesday: No ferry service.
//     Wednesdays - Fridays: No regularly scheduled service (school-group
//       trips only, posted separately; not included).
//     Saturdays/Sundays: Depart TIBURON: 10 am, 11 am, 1 pm, (3 pm – campers
//       only); Depart Angel Island: 10:20 am, 11:20 am, 1:20 pm, 3:20 pm.
//     "We are closed on Christmas Day."
//     January: "New Years Day - Jan. 1, 27 & Martin Luther King Jr. Day - Jan.
//       18, 27", the same times.
//     February: "Presidents' Day - Feb. 15, 27", the same times.
//   April 2027: boats on Thursdays and Fridays too, and more at weekends.
//   May 2027: "Coming Soon!"
//
// `through` is the last day of March, before the April schedule: from
// 2027-04-01 its pairs read "Timetable expired" until April is copied in.
//
// Choices (docs/data-pipeline.md "Transcribed timetables"):
// - The 3 pm boat from Tiburon is for campers only, so it is left out; the
//   3:20 pm return is "open to all ticket holders" and is in.
// - The page prints no crossing time ("Return times are 20 minutes after each
//   departure time"). Arrivals are the departure plus CROSSING_MINUTES (15, a
//   placeholder; OpenStreetMap's route says 12).
// - The page says "Schedule subject to change without notice" and posts
//   weather cancellations on the page itself (a WhenBoat advisory can carry
//   one).
//
// Coordinates: OpenStreetMap (© OpenStreetMap contributors, ODbL), node
// 1396367828 "Tiburon Ferry Terminal" (network AITF, the Angel Island ferry's
// own pier, about 25 m from Golden Gate Ferry's) and node 1142601740 "Angel
// Island Ferry Terminal" (Ayala Cove), from the norcal extract of 2026-12-05.

import type { Transcription } from "../../lib/transcription.ts";
import { clock, plus } from "./printed.ts";

/** A placeholder: the page prints no crossing time, and none has been timed. */
export const CROSSING_MINUTES = 15;

const DEPART_TIBURON = ["10 am", "11 am", "1 pm"]; // the page's "(3 pm – campers only)" is left out
const DEPART_ANGEL_ISLAND = ["10:20 am", "11:20 am", "1:20 pm", "3:20 pm"];

const leg = (from: string, to: string, printed: string) => {
  const depart = clock(printed);
  return { from, depart, to, arrive: plus(depart, CROSSING_MINUTES) };
};

export const ANGEL_ISLAND_FERRY_PAGE = "https://angelislandferry.com/schedule";

export const ANGEL_ISLAND_TIBURON_FERRY: Transcription = {
  page: ANGEL_ISLAND_FERRY_PAGE,
  checked: "2026-12-31",
  dated: true,
  start: "2026-12-08",
  through: "2027-03-31",
  agency: { name: "Angel Island Tiburon Ferry", url: "https://angelislandferry.com", phone: "(415) 435-2131" },
  stops: [
    { id: "tiburon", name: "Tiburon, 21 Main Street", lat: "37.8725181", lon: "-122.4555198" },
    { id: "angel-island", name: "Angel Island, Ayala Cove", lat: "37.8687020", lon: "-122.4353033" },
  ],
  route: { id: "aitf", name: "Tiburon - Angel Island" },
  services: [
    {
      id: "weekend",
      days: [6, 7],
      trips: [
        ...DEPART_TIBURON.map((t) => leg("tiburon", "angel-island", t)),
        ...DEPART_ANGEL_ISLAND.map((t) => leg("angel-island", "tiburon", t)),
      ],
    },
  ],
  exceptions: [
    { date: "2026-12-25", name: "Christmas Day", runs: "none" },
    { date: "2027-01-01", name: "New Year's Day", runs: "weekend" },
    { date: "2027-01-18", name: "Martin Luther King Jr. Day", runs: "weekend" },
    { date: "2027-02-15", name: "Presidents' Day", runs: "weekend" },
  ],
};
