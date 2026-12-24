// San Francisco Bay Ferry's boats and the water shuttle's Woodstock. A fact
// with no source is left out of a boat's entry (null). Checked 2026-12-24:
// - people, bikes, class, builder and service speed, and the year where the
//   next line gives none: https://sanfranciscobayferry.com/meet-our-fleet/
// - the years of the Hydrus, Pyxis and Dorado classes:
//   https://sanfranciscobayferry.com/timeline/ (Zalophus:
//   https://sanfranciscobayferry.com/celebrating-mv-zalophus/)
// - Woodstock: https://www.alamedaca.gov/watershuttle
// - the names: docs/data-pipeline.md "Boat facts"

import type { BoatFacts } from "../lib/live/boats.ts";

const gemini = {
  people: 225,
  bikes: 34,
  class: "Gemini",
  knots: 26,
  builder: "Kvichak Marine / Nichols Brothers",
};
const hydrus = { people: 400, bikes: 50, class: "Hydrus", knots: 27, builder: "Vigor / Kvichak Marine" };
const pyxis = { people: 445, bikes: 24, class: "Pyxis", knots: 34, builder: "Dakota Creek Industries" };
const dorado = { people: 320, bikes: 25, class: "Dorado", knots: 36, builder: "Mavrik Marine" };

/** By boat name. `name` is a `boatFact.name.*` string (service/fixtures/strings). */
export const sfbayFleet: Record<string, BoatFacts> = {
  Argo: { ...hydrus, since: 2018, name: "argo" },
  Carina: { ...hydrus, since: 2019, name: "carina" },
  Cetus: { ...hydrus, since: 2017, name: "cetus" },
  Hydrus: { ...hydrus, since: 2017, name: "hydrus" },
  Gemini: { ...gemini, since: 2008, name: "gemini" },
  Pisces: { ...gemini, since: 2008, name: "pisces" },
  Scorpio: { ...gemini, since: 2009, name: "scorpio" },
  Taurus: { ...gemini, since: 2009, name: "taurus" },
  Delphinus: { ...dorado, since: 2024, name: "delphinus" },
  Dorado: { ...dorado, since: 2022, name: "dorado" },
  Karl: { ...dorado, since: 2025, name: "karl" },
  Zalophus: { ...dorado, since: 2025, name: "zalophus" },
  Lyra: { ...pyxis, since: 2020, name: "lyra" },
  Pyxis: { ...pyxis, since: 2019, name: "pyxis" },
  Vela: { ...pyxis, since: 2019, name: "vela" },
  Intintoli: {
    people: 349,
    bikes: 10,
    class: null,
    since: 1997,
    knots: 34,
    builder: "Dakota Creek Industries",
    name: "intintoli",
  },
  Peralta: { people: 331, bikes: 20, class: null, since: 2002, knots: 25, builder: "Nichols Brothers", name: null },
  "Mare Island": {
    people: 330,
    bikes: 10,
    class: null,
    since: 1997,
    knots: 34,
    builder: "Dakota Creek Industries",
    name: "mareIsland",
  },
  Woodstock: { people: 31, bikes: 14, class: null, since: 2024, knots: null, builder: null, name: "woodstock" },
};
