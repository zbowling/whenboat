// boat-share/cases.json: the card and the link a rider shares from Live boats
// (docs/flows/share-a-boat.md).
//
// Hand-written, like everything build.mjs emits. December in San Francisco is
// UTC-8, so 11:25 there is 19:25Z.

const ORIGIN = "https://whenboat.app";
const TZ = "America/Los_Angeles";

const vela = {
  name: "Vela",
  seen: "2026-12-26T11:20:20-08:00",
  dock: null,
  arrival: { id: "sf-ferry-building", place: "San Francisco", due: "2026-12-26T11:25:00-08:00" },
};
const dorado = { name: "Dorado", seen: "2026-12-26T16:05:00-08:00", dock: "San Francisco", arrival: null };

export function boatShareFixtures() {
  return {
    description:
      "Sharing a boat from Live boats. slugs: boatSlug(name), a boat's name in a link: lower case, no leading `MV `, each run of anything but a-z and 0-9 a single `-`, none at the ends. cards: shareCard(boat, kind, timeZone, clock, origin, lang), what the picture says and the message and link that go with it. kind `arrival` has the time the timetable gives for the boat's next stop, large, over the boat and the date, and a link with `to` and `due`; kind `boat` has the boat's name, large, over the date and time it was seen, and a link with the boat alone. value and period are set apart; period is null in 24 h, and the period comes first in Chinese only in the message. links: parseBoatLink(url, origins), null for anything that isn't a boat link; `to` and `due` come together or not at all, and nothing else is read. trips: sharedTrip(due, place, now, timeZone, clock, lang), the line a shared arrival opens with: due while it is ahead, then was due for the rest of that day, then the date of the trip, so a passed time never reads as one to come.",
    slugs: [
      { name: "Vela", expect: "vela" },
      { name: "MV Mare Island", expect: "mare-island" },
      { name: "  Bay Breeze ", expect: "bay-breeze" },
      { name: "Mvula", expect: "mvula" },
      { name: "St. Helena II", expect: "st-helena-ii" },
    ],
    cards: [
      {
        id: "an-arrival",
        boat: vela,
        kind: "arrival",
        clock: "h12",
        expect: {
          lead: "Due in San Francisco",
          value: "11:25",
          period: "AM",
          detail: "Vela · Sat Dec 26",
          text: "I’m due in San Francisco at 11:25 AM on the Vela. See where it is now:",
          url: `${ORIGIN}/boat/vela?to=sf-ferry-building&due=2026-12-26T1125`,
        },
      },
      {
        id: "an-arrival-in-24-hours",
        boat: { ...vela, arrival: { ...vela.arrival, due: "2026-12-26T17:05:00-08:00" } },
        kind: "arrival",
        clock: "h24",
        expect: {
          lead: "Due in San Francisco",
          value: "17:05",
          period: null,
          detail: "Vela · Sat Dec 26",
          text: "I’m due in San Francisco at 17:05 on the Vela. See where it is now:",
          url: `${ORIGIN}/boat/vela?to=sf-ferry-building&due=2026-12-26T1705`,
        },
      },
      {
        id: "an-arrival-after-midnight-has-its-own-date",
        boat: {
          ...vela,
          seen: "2026-12-26T23:50:00-08:00",
          arrival: { ...vela.arrival, due: "2026-12-27T00:10:00-08:00" },
        },
        kind: "arrival",
        clock: "h12",
        expect: {
          lead: "Due in San Francisco",
          value: "12:10",
          period: "AM",
          detail: "Vela · Sun Dec 27",
          text: "I’m due in San Francisco at 12:10 AM on the Vela. See where it is now:",
          url: `${ORIGIN}/boat/vela?to=sf-ferry-building&due=2026-12-27T0010`,
        },
      },
      {
        id: "a-boat-under-way",
        boat: vela,
        kind: "boat",
        clock: "h12",
        expect: {
          lead: "Look who’s out on the Bay",
          value: "Vela",
          period: null,
          detail: "Sat Dec 26 · 11:20 AM",
          text: "The Vela is out on the Bay. See where it is now:",
          url: `${ORIGIN}/boat/vela`,
        },
      },
      {
        id: "a-boat-at-its-dock",
        boat: dorado,
        kind: "boat",
        clock: "h12",
        expect: {
          lead: "Docked at San Francisco",
          value: "Dorado",
          period: null,
          detail: "Sat Dec 26 · 4:05 PM",
          text: "The Dorado is docked at San Francisco. See where it is now:",
          url: `${ORIGIN}/boat/dorado`,
        },
      },
      {
        id: "spanish",
        lang: "es",
        boat: vela,
        kind: "arrival",
        clock: "h24",
        expect: {
          lead: "Llegada a San Francisco",
          value: "11:25",
          period: null,
          detail: "Vela · sáb 26 dic",
          text: "Llego a San Francisco en el Vela: 11:25. Mira dónde está ahora:",
          url: `${ORIGIN}/boat/vela?to=sf-ferry-building&due=2026-12-26T1125`,
        },
      },
    ].map((c) => ({ ...c, timeZone: TZ, origin: ORIGIN })),
    origins: [ORIGIN],
    links: [
      { url: `${ORIGIN}/boat/vela`, expect: { boat: "vela", to: null, due: null } },
      { url: `${ORIGIN}/boat/Vela/`, expect: { boat: "vela", to: null, due: null } },
      {
        url: `${ORIGIN}/boat/vela?to=sf-ferry-building&due=2026-12-26T1125`,
        expect: { boat: "vela", to: "sf-ferry-building", due: "2026-12-26T1125" },
      },
      {
        url: `${ORIGIN}/boat/vela?utm_source=x&due=2026-12-26T1125&to=sf-ferry-building#live-boats`,
        expect: { boat: "vela", to: "sf-ferry-building", due: "2026-12-26T1125" },
      },
      { url: `${ORIGIN}/boat/vela?to=sf-ferry-building`, expect: { boat: "vela", to: null, due: null } },
      { url: `${ORIGIN}/boat/vela?to=oakland&due=2026-02-30T1125`, expect: { boat: "vela", to: null, due: null } },
      { url: `${ORIGIN}/boat/vela?to=oakland&due=2026-12-26T2460`, expect: { boat: "vela", to: null, due: null } },
      { url: `${ORIGIN}/boat/vela?to=oak%20land&due=2026-12-26T1125`, expect: { boat: "vela", to: null, due: null } },
      { url: `${ORIGIN}/boat/`, expect: null },
      { url: `${ORIGIN}/boat/a%2Fb`, expect: null },
      { url: `${ORIGIN}/boat/vela/more`, expect: null },
      { url: `${ORIGIN}/boats/vela`, expect: null },
      { url: `${ORIGIN}/`, expect: null },
      { url: "https://example.com/boat/vela", expect: null },
      { url: "https://whenboat.app@example.com/boat/vela", expect: null },
    ],
    trips: [
      ["ahead", "2026-12-26T11:20:20-08:00", "h12", "Due in San Francisco at 11:25 AM"],
      ["to-the-minute", "2026-12-26T11:24:59-08:00", "h12", "Due in San Francisco at 11:25 AM"],
      ["the-minute-it-is-due", "2026-12-26T11:25:00-08:00", "h12", "Was due in San Francisco at 11:25 AM"],
      ["later-that-day", "2026-12-26T23:59:00-08:00", "h24", "Was due in San Francisco at 11:25"],
      ["the-next-day", "2026-12-27T00:00:00-08:00", "h12", "That trip was Sat Dec 26"],
      ["a-year-later", "2027-12-26T09:00:00-08:00", "h12", "That trip was Sat Dec 26"],
    ].map(([id, now, clock, expect]) => ({
      id,
      due: "2026-12-26T1125",
      place: "San Francisco",
      now,
      timeZone: TZ,
      clock,
      expect,
    })),
  };
}
