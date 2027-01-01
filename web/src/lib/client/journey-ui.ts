// The journey line above FROM (or the line in its place, for an end the rider
// set) and the directions link beside it. It holds the location on screen only
// for the length of a draw: nothing here stores or sends it
// (test/location.test.ts reads this file).

import { directionsHidden } from "../engine/directions";
import { distanceUnits, youLine } from "../engine/journey";
import type { Answer, TerminalRef } from "../engine/types";
import type { TravelTable } from "../engine/travel";
import { directionsTarget, type WebDirectionsChoice } from "./directions-ui";
import { $, h, setText, show } from "./dom";
import type { TripHere } from "./here-session";
import { uiLang } from "./i18n";

/** The trip on screen, when it leaves from where the rider is. */
interface Journey {
  trip: TripHere;
  answer: Answer;
  from: TerminalRef;
  /** `Getting there`, or `other` for a terminal the rider reaches their own way. */
  settingFor: string;
  /** The travel table holds the gates this pair's boats leave from (the engine's `locationApplies`). */
  applies: boolean;
}

export interface JourneyDeps {
  /** The FROM picker, described by the line's spoken form. */
  fromSel: HTMLSelectElement;
  /** The travel table, once it has loaded. */
  table(): TravelTable | null;
  loadTable(): Promise<TravelTable | null>;
  /** A terminal's full name. */
  name(id: string): string;
  /** The way of getting to that terminal, as the mode row shows it. */
  wayTo(from: string): string;
  /** The maps app picked in Settings, if any. */
  directionsApp(): WebDirectionsChoice | null | undefined;
}

export function createJourney(deps: JourneyDeps) {
  /** The journey line's units from the browser's region; there is no setting. */
  const units = distanceUnits(browserRegion());
  // The directions link (drawDirections): one element, moved between the journey line and the FROM name.
  const dirLink = $("directions", HTMLAnchorElement);
  const fromValue = $("from-value");
  /** The FROM terminal the link was last drawn for, and whether this page has asked for the table for it. */
  let dirFrom: string | null = null;
  /**
   * A fresh fix with no estimate in the rider's way: no directions (engine
   * `directionsHidden`). Never for a pair whose boats use other gates than the
   * table's: it has no estimate from anywhere, so that says nothing of the way there.
   */
  let dirHidden = false;
  let dirAsked = false;

  /** The line under the FROM end when the journey line has nothing to say, with the same dots into FROM. */
  function drawFromTime(text: string, spoken: string) {
    const youEl = $("you");
    const el = $("you-text");
    if (el.dataset.text !== text) {
      el.replaceChildren(text);
      el.dataset.text = text;
    }
    youEl.classList.remove("legless", "finding");
    youEl.classList.add("fixed");
    show(youEl, true);
    setText($("you-heard"), spoken);
    deps.fromSel.setAttribute("aria-describedby", "you-heard");
    drawDirections(dirFrom);
  }

  /**
   * The journey line above FROM (docs/domain/commute-model.md "The journey
   * line"; docs/platforms/web.md): the engine's `youLine` from the fix the
   * leave time used (`trip.journey`), the answer's own basis and
   * at-the-terminal test, and the browser's region for the units. The
   * words, the dot and the leg are `aria-hidden` (the directions link that
   * ends the line is not: drawDirections); a screen reader hears the
   * engine's spoken form on the FROM picker (`aria-describedby`). No line:
   * the route without it. The distance lives only in this element's text.
   */
  function drawJourney(o: Journey | null) {
    const shown = o?.answer.travelBasis
      ? youLine(
          {
            location: o.trip.journey.location,
            atFrom: o.trip.plan.commute?.atFrom === true || o.answer.atTerminal === true,
            atTo: o.trip.journey.atTo,
            crowMm: o.trip.journey.crowMm,
            units,
            basis: o.answer.travelBasis,
            ownWay: o.settingFor === "other",
            hereBand: o.trip.journey.hereBand,
            // The browser gives one position per request, so none is an early one.
            early: false,
            accessTo: "terminal",
            from: o.from.name,
          },
          uiLang(),
        ).line
      : null;
    const youEl = $("you");
    const text = $("you-text");
    // The engine's line as it is, laid out in its ` · ` parts so a wrap falls
    // only between them; each part after the first carries its ` · ` in front
    // (board.css clips the one that starts a wrapped line, so no line ends in `·`).
    const parts = shown ? shown.text.split(" · ") : [];
    if (text.dataset.text !== (shown?.text ?? "")) {
      text.replaceChildren(
        h(
          "span",
          { class: "you-flow" },
          ...parts.map((p, i) =>
            i === 0
              ? h("span", { class: "you-part you-who" }, h("span", { "aria-hidden": "true" }, p))
              : h(
                  "span",
                  { class: "you-part" },
                  h("span", { "aria-hidden": "true" }, h("span", { class: "you-sep" }, " · "), p),
                ),
          ),
        ),
      );
      text.dataset.text = shown?.text ?? "";
    }
    youEl.classList.toggle("legless", shown !== null && shown.leg === null);
    youEl.classList.toggle("finding", shown?.distance === "");
    show(youEl, shown !== null);
    setText($("you-heard"), shown?.spoken ?? "");
    if (shown) deps.fromSel.setAttribute("aria-describedby", "you-heard");
    else deps.fromSel.removeAttribute("aria-describedby");
  }

  /**
   * The journey line, then the directions link after it (or after the FROM
   * name). A link that had the focus keeps it when the redraw moves it.
   */
  function drawYou(journey: Journey | null, from: string | null) {
    const focused = document.activeElement === dirLink;
    $("you").classList.remove("fixed");
    drawJourney(journey);
    dirHidden =
      journey?.applies === true &&
      directionsHidden(journey.settingFor, journey.trip.journey.location, journey.trip.journey.hereBand);
    drawDirections(from);
    if (focused && !dirLink.hidden && document.activeElement !== dirLink) dirLink.focus({ preventScroll: true });
  }

  /**
   * Directions to the FROM terminal (docs/design/directions.md, "Web board"):
   * the engine's link to the terminal's access point in the travel table, in
   * the way of getting to FROM the mode row shows (`wayTo`: a saved place's
   * way, else the terminal's own, else the default; `other`, so transit,
   * where the rider reaches it their own way), for the app Settings names (else Apple
   * Maps on Apple devices and Google Maps elsewhere, from the user agent,
   * read here and never sent). At the right end of the journey line while
   * it shows, else after the FROM name. The table is fetched once per page
   * load, when the first FROM name is drawn, whether or not location is on;
   * until it arrives, or if it fails, or for a terminal it doesn't hold,
   * there is no link and nothing says why. The click is the browser's own:
   * a new tab, no opener, no Referer.
   */
  function drawDirections(from: string | null) {
    dirFrom = from;
    if (from && !deps.table() && !dirAsked) {
      dirAsked = true;
      void deps.loadTable().then((t) => {
        if (t) drawDirections(dirFrom);
      });
    }
    const target =
      from && !dirHidden
        ? directionsTarget({
            table: deps.table(),
            from,
            name: deps.name(from),
            gettingThere: deps.wayTo(from),
            saved: deps.directionsApp(),
            userAgent: navigator.userAgent,
            lang: uiLang(),
          })
        : null;
    // On the journey line; after the FROM name when that line is a place's or the rider's own minutes.
    const you = $("you");
    const home = you.hidden || you.classList.contains("fixed") ? fromValue : you;
    if (dirLink.parentElement !== home) home.append(dirLink);
    show(dirLink, target !== null);
    if (!target) {
      dirLink.removeAttribute("href");
      return;
    }
    dirLink.href = target.href;
    dirLink.target = target.target;
    dirLink.rel = target.rel;
    dirLink.dataset.app = target.app;
    dirLink.setAttribute("aria-label", target.label);
    setText($("directions-hint"), target.hint);
  }

  return { drawYou, drawFromTime };
}

/**
 * The region of the browser's language (`en-GB` → `GB`; a bare `de` is
 * filled in by `Intl.Locale#maximize`, → `DE`), or null when it can't be
 * read: journey.ts `distanceUnits` reads null as miles.
 */
function browserRegion(): string | null {
  try {
    return new Intl.Locale(navigator.language).maximize().region ?? null;
  } catch {
    return null;
  }
}
