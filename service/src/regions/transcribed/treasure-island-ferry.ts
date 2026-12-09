// Treasure Island Ferry (San Francisco Ferry Building, Gate B ↔ Treasure
// Island), transcribed by hand from the operator's page, https://www.tisf.com/ferry,
// read 2026-12-08. The operator publishes no GTFS; the only GTFS copy is 511's,
// which WhenBoat never uses. Each row below is one row of the page's tables,
// copied as printed: "DEPART TREASURE ISLAND", "ARRIVE DOWNTOWN SF/GATE B",
// "DEPART DOWNTOWN SF/GATE B", "ARRIVE TREASURE ISLAND". The Saturday and Sunday
// table is the page's second tab ("Saturday and Sunday"). The page's empty
// "unavailable" row in each table (the midday gap) is not a boat.
//
// UNVERIFIED, for the owner (docs/data-pipeline.md "Transcribed timetables"):
// - The page gives no dates and no holiday table ("Schedules vary between
//   weekdays, weekends, and holidays"). The holidays below follow the
//   operator's alerts of 2025, seen only as search snippets: Christmas Day
//   closed, Christmas Eve and New Year's Eve the usual table, New Year's Day
//   the weekend table. `through` stops before Martin Luther King Jr. Day.
// - San Francisco Bay Ferry is planned to take the route over; when it does,
//   its own feed replaces this transcription.
//
// Coordinates: OpenStreetMap (© OpenStreetMap contributors, ODbL), node
// 9335172179 "Treasure Island Ferry Terminal" and node 1142640642, the Ferry
// Building's Gate B (network "San Francisco Bay Ferry;Golden Gate Ferry;
// Treasure Island Ferry"), from the norcal extract of 2026-12-05.

import type { Transcription } from "../../lib/transcription.ts";
import { boat } from "./printed.ts";

/** One printed row: the island's departure and its arrival in San Francisco, then the return. */
type Row = [departTI: string, arriveSF: string, departSF: string, arriveTI: string];

const MONDAY_FRIDAY: Row[] = [
  ["7:30am", "7:38am", "7:50am", "7:58am"],
  ["8:10am", "8:18am", "8:25am", "8:33am"],
  ["8:45am", "8:53am", "9:05am", "9:13am"],
  ["10:20am", "10:28am", "10:40am", "10:48am"],
  ["11:30am", "11:38am", "11:50am", "11:58am"],
  ["12:15pm", "12:23pm", "12:35pm", "12:43pm"],
  ["1:00pm", "1:08pm", "1:20pm", "1:28pm"],
  ["3:00pm", "3:08pm", "3:20pm", "3:28pm"],
  ["3:55pm", "4:03pm", "4:15pm", "4:23pm"],
  ["4:35pm", "4:43pm", "4:55pm", "5:03pm"],
  ["5:50pm", "5:58pm", "6:10pm", "6:18pm"],
  ["6:30pm", "6:38pm", "6:50pm", "6:58pm"],
  ["7:15pm", "7:23pm", "7:35pm", "7:43pm"],
  ["8:00pm", "8:08pm", "8:20pm", "8:28pm"],
];

const SATURDAY_SUNDAY: Row[] = [
  ["9:30am", "9:38am", "9:50am", "9:58am"],
  ["10:15am", "10:23am", "10:35am", "10:43am"],
  ["11:00am", "11:08am", "11:20am", "11:28am"],
  ["12:00pm", "12:08pm", "12:20pm", "12:28pm"],
  ["12:45pm", "12:53pm", "1:05pm", "1:13pm"],
  ["1:30pm", "1:38pm", "1:50pm", "1:58pm"],
  ["3:30pm", "3:38pm", "3:50pm", "3:58pm"],
  ["4:15pm", "4:23pm", "4:35pm", "4:43pm"],
  ["5:00pm", "5:08pm", "5:20pm", "5:28pm"],
  ["6:15pm", "6:23pm", "6:35pm", "6:43pm"],
  ["7:00pm", "7:08pm", "7:20pm", "7:28pm"],
  ["7:45pm", "7:53pm", "8:05pm", "8:13pm"],
  ["8:30pm", "8:38pm", "8:50pm", "8:58pm"],
];

const trips = (rows: Row[]) =>
  rows.flatMap(([departTI, arriveSF, departSF, arriveTI]) => [
    boat("ti", departTI, "sf", arriveSF),
    boat("sf", departSF, "ti", arriveTI),
  ]);

export const TREASURE_ISLAND_FERRY_PAGE = "https://www.tisf.com/ferry";

export const TREASURE_ISLAND_FERRY: Transcription = {
  page: TREASURE_ISLAND_FERRY_PAGE,
  checked: "2026-12-08",
  dated: false,
  start: "2026-12-08",
  through: "2027-01-17",
  agency: { name: "Treasure Island Ferry", url: "https://www.tisf.com/ferry", phone: "(510) 214-2812" },
  stops: [
    { id: "sf", name: "San Francisco Ferry Building, Gate B", lat: "37.7968177", lon: "-122.3931487" },
    { id: "ti", name: "Treasure Island Ferry Landing", lat: "37.8161599", lon: "-122.3732006" },
  ],
  route: { id: "ti", name: "Treasure Island - San Francisco" },
  services: [
    { id: "weekday", days: [1, 2, 3, 4, 5], trips: trips(MONDAY_FRIDAY) },
    { id: "weekend", days: [6, 7], trips: trips(SATURDAY_SUNDAY) },
  ],
  exceptions: [
    { date: "2026-12-24", name: "Christmas Eve", runs: "usual" },
    { date: "2026-12-25", name: "Christmas Day", runs: "none" },
    { date: "2026-12-31", name: "New Year's Eve", runs: "usual" },
    { date: "2027-01-01", name: "New Year's Day", runs: "weekend" },
  ],
};
