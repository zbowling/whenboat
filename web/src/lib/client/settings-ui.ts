// Settings dialog (docs/domain/commute-model.md, "Settings"). Every control
// acts and is saved at once, as in the apps: there is no working copy and
// nothing to save or cancel. Out of the reading path; nothing here is ever
// placed in a URL. The option labels are the engine's (pace.ts); the rest are
// UI labels, approved copy.

import { TELEMETRY_AVAILABLE } from "../config";
import { type GettingThere, GETTING_THERE, gettingThereFrom, PACE, type Said } from "../engine/pace";
import { tr } from "../engine/i18n";
import type { Clock } from "../engine/types";
import { $, h, setText, show } from "./dom";
import type { HereStatus } from "./here-session";
import { type ClockPref, LIMITS, type Prefs, type TerminalTime } from "./prefs";
import type { EntryWords } from "./trips";
import { isMapLight } from "./bay-light";
import { automaticDirectionsApp, isDirectionsChoice } from "./directions-ui";
import { type LangChoice, isLangChoice, LANGUAGE_NAMES, ui, uiLang } from "./i18n";
import { enText } from "./ui-strings";

export interface SettingsDeps {
  prefs(): Prefs;
  /** Saves the change at once and redraws the board. */
  set(patch: Partial<Prefs>): void;
  /** Removes everything WhenBoat stored in this browser (route counts, being opt-in, end up off). */
  reset(): void;
  systemClock: Clock;
  /** The browser sends Global Privacy Control (noted under the route-count switch, when a build has one). */
  gpc: boolean;
  /** About: which timetable this browser has (`timetableAbout()`), read when the dialog opens. */
  timetable(): string;
  /**
   * The terminal on screen (the trip's FROM), for `Getting there` and
   * `Time to the terminal`: its name, the rider's time for it (else the
   * default 10) and whether they set it, whether they reach it their own way, and the way of getting
   * there (its own choice, else the default). Null with no trip on screen.
   */
  terminal(): { id: string; name: string; minutes: number; set: boolean; ownTime: boolean; way: GettingThere } | null;
  setTerminal(id: string, time: TerminalTime): void;
  /**
   * `Getting there` for one terminal: its own choice. Keeps the terminal's
   * `ownTime`: clearing it is `Use
   * WhenBoat's estimate`'s job here (only the mode row clears it).
   */
  setWay(id: string, way: GettingThere): void;
  /** What a pace does to the estimate in hand (the engine's `paceEffect`), or null with none or at 100%. */
  paceEffect(pace: string): Said | null;
  /** Everything the trip memory holds, in words, newest day first, and the stored pick. */
  memory(): { pick: EntryWords | null; days: { heading: string; entries: EntryWords[] }[] };
  /** `Forget my trips`: the memory and the pick. */
  forget(): void;
  /** A terminal's short name, for the note about moved commutes. */
  name(id: string): string;
  /** The browser's user agent, read in the page only: what `Directions open in`'s Automatic opens. */
  userAgent: string;
  /** Display → Language: the rider's choice, and setting it (applied at once, kept in localStorage only). */
  language: {
    choice(): LangChoice;
    set(choice: LangChoice): void;
  };
  /** The in-memory location session (here-session.ts). */
  location: {
    /** The browser has the Geolocation API in a secure context; without it there's no switch. */
    supported: boolean;
    /** The rider's wish, with the ask answered in this browser. */
    on(): boolean;
    /**
     * The switch's tap: on asks for a fix now (inside this tap, the only way
     * the browser may ask); off drops everything in memory. Either way the
     * switch is saved at once.
     */
    toggle(on: boolean): void;
    /** `Use my location`: a fix from a tap. */
    useMyLocation(): void;
    status(): HereStatus;
    /** Location is in use: the wish and the browser's grant. */
    granted(): boolean;
    /** `More exact times`: rounded places are sent to the router. */
    exact(): boolean;
    setExact(on: boolean): void;
  };
}

/**
 * Where `open` puts focus: the note about moved commutes, the `Getting there`
 * choices, or the `Time to {terminal}` select (the mode row's `Custom
 * time` with no time of the rider's own: docs/design/mode-picker.md).
 */
export type SettingsFocus = "moved" | "getting-there" | "time";

/**
 * Location is in use: the rider's wish, no refusal and the browser's grant.
 * The one test for `Your timing`'s location rows (`Getting there`, the pace)
 * and the board's mode row, so the two never disagree.
 */
export function locationInUse(loc: Pick<SettingsDeps["location"], "supported" | "on" | "status" | "granted">): boolean {
  const on = loc.supported && loc.on();
  const st = loc.status();
  return on && !(st.access === "denied" || st.refused) && loc.granted();
}

/**
 * Location is off, in a browser that has it: no wish, no grant, or a no. Not
 * while a tap waits for its fix or before the grant is read, so nothing says
 * `off` for a moment on the way to on.
 * Flow: docs/flows/time-to-terminal.md#know-when-there-is-no-time
 */
export function locationOff(loc: Pick<SettingsDeps["location"], "supported" | "on" | "status" | "granted">): boolean {
  if (!loc.supported || locationInUse(loc)) return false;
  const st = loc.status();
  const denied = st.access === "denied" || st.refused;
  return !loc.on() || denied || (st.known && !st.attempting);
}

/**
 * What the move from saved commutes kept and didn't (UI label, approved copy;
 * the apps' one-time note has the same words: commute-model.md
 * "Cross-platform parity"), from the engine's `dropped` list and notes:
 * `commute windows`, `commute days`, `place names`, `parking minutes`,
 * `commute a ⇄ b` for each commute that isn't the trip WhenBoat starts from,
 * and `headsUpRetired`.
 */
export function movedText(moved: readonly string[], name: (id: string) => string): string {
  const others = moved.flatMap((m) => {
    const pair = /^commute (\S+) ⇄ (\S+)$/.exec(m);
    return pair?.[1] && pair[2] ? [ui("moved.commute", { a: name(pair[1]), b: name(pair[2]) })] : [];
  });
  const plain = moved.filter((m) => !m.startsWith("commute ") || /^commute (windows|days)$/.test(m));
  const gone = [...plain.filter((m) => m !== HEADS_UP_RETIRED).map(droppedWords), ...others];
  const lines = [ui("moved.kept")];
  if (moved.includes(HEADS_UP_RETIRED)) lines.push(ui("moved.headsUp"));
  if (gone.length) lines.push(ui("moved.gone", { list: gone.join(uiLang().startsWith("zh") ? "、" : ", ") }));
  return lines.join(uiLang().startsWith("zh") ? "" : " ");
}

/** The engine's `dropped` words in the page's language (an unknown one reads as it is). */
const DROPPED = {
  "commute windows": "moved.windows",
  "commute days": "moved.days",
  "place names": "moved.places",
  "parking minutes": "moved.parking",
} as const;
const droppedWords = (m: string) => (m in DROPPED ? ui(DROPPED[m as keyof typeof DROPPED]) : m);

const HEADS_UP_RETIRED = "headsUpRetired";
/** The one-time note's words, as on the apps (approved copy). */
export const MOVED_KEPT = enText("moved.kept");
export const MOVED_HEADS_UP = enText("moved.headsUp");

export function createSettings(deps: SettingsDeps) {
  const dlg = $("settings", HTMLDialogElement);
  const form = $("settings-form", HTMLFormElement);
  // The route-count switch exists only in a build with route counts (none in v1).
  const shareRoutes = TELEMETRY_AVAILABLE ? $("s-telemetry", HTMLInputElement) : null;
  const movedBox = $("s-moved");
  const paceBox = $("s-pace", HTMLFieldSetElement);
  const paceHelp = $("s-pace-help");
  const paceHeard = $("s-pace-heard");
  const buffer = $("s-buffer", HTMLInputElement);
  const bufferLess = $("s-buffer-less", HTMLButtonElement);
  const bufferMore = $("s-buffer-more", HTMLButtonElement);
  const gettingBox = $("s-getting", HTMLFieldSetElement);
  /** `From {terminal}`: which terminal `Getting there` applies to (the engine's `gettingThereFrom`). */
  const gettingFrom = $("s-getting-from", HTMLElement);
  const timeBox = $("s-time");
  const timeLabel = $("s-time-label");
  const timeSelect = $("s-time-select", HTMLSelectElement);
  const timeEstimate = $("s-time-estimate", HTMLButtonElement);
  const hereBox = $("s-here");
  const hereOn = $("s-here-on", HTMLInputElement);
  const exactOn = $("s-exact-on", HTMLInputElement);
  const hereStatus = $("s-here-status-text");
  const hereHelp = $("s-here-status-help");
  const hereUse = $("s-here-use", HTMLButtonElement);
  const hereShort = $("s-here-short");
  const hereAbout = $("s-here-about");
  const tripsList = $("s-trips-list");
  const tripsEmpty = $("s-trips-empty");
  const forgetBtn = $("s-forget", HTMLButtonElement);
  const forgetConfirm = $("s-forget-confirm");
  const waveMotion = $("s-wave-motion", HTMLInputElement);
  const directions = $("s-directions", HTMLSelectElement);
  const mapLight = $("s-map-light", HTMLSelectElement);
  const mapWeather = $("s-map-weather", HTMLInputElement);
  const radios = (name: string) => [...form.querySelectorAll<HTMLInputElement>(`input[name="${name}"]`)];
  const name = (id: string) => deps.name(id);

  /** The footer under `Your pace`: the engine's effect on the estimate in hand, or that it scales the estimate. */
  function showPace(announce: boolean) {
    const said = deps.paceEffect(deps.prefs().pace);
    const lead = ui("settings.paceLead");
    setText(paceHelp, `${lead}${lead.endsWith("。") ? "" : " "}${said ? said.text : ui("settings.paceScales")}`);
    // Heard only when a choice changed it: the arrow is read as `now`.
    if (announce) setText(paceHeard, said ? said.spoken : "");
  }

  function showTiming() {
    const p = deps.prefs();
    const on = deps.location.supported && deps.location.on();
    const st = deps.location.status();
    const denied = on && (st.access === "denied" || st.refused);
    // The switch reads on only with the wish AND the grant (trip/cases.json `setup`'s locationOn): while the
    // browser hasn't granted yet (Safari's prompt, a lapsed "Allow this time") the board uses the usual time,
    // so the rows that need an estimate stay hidden and the Time row stays changeable.
    const using = locationInUse(deps.location);

    show(movedBox, p.moved !== null);
    if (p.moved) setText($("s-moved-text"), movedText(p.moved, name));

    show(paceBox, using);
    for (const r of radios("s-pace")) r.checked = r.value === p.pace;
    showPace(false);

    showBuffer(p.bufferMinutes);

    // `Getting there` is the trip's FROM's: its own choice, else the default, and the label says which terminal.
    const t = deps.terminal();
    const way = t?.way ?? p.gettingThere;
    show(gettingBox, using);
    for (const r of radios("s-getting")) r.checked = r.value === way;
    show(gettingFrom, t !== null);
    if (t) setText(gettingFrom, gettingThereFrom(t.name, uiLang()));
    gettingFrom.dataset.terminal = t?.id ?? "";

    // One row, for the terminal on screen, only when there is no estimate to use.
    const typed = t !== null && (!using || way === "other" || t.ownTime);
    show(timeBox, typed);
    if (t && typed) {
      setText(timeLabel, ui("settings.timeTo", { name: t.name }));
      // The short list; a time carried over from an old commute (12, say) keeps its own row.
      const choices = [...new Set([...PACE.typedChoices, t.minutes])].sort((a, b) => a - b);
      // With location off and no time set, the answer uses none, so the list doesn't claim one.
      const unset = !t.set && locationOff(deps.location);
      const key = [uiLang(), unset, ...choices].join("|");
      if (timeSelect.dataset.key !== key) {
        timeSelect.replaceChildren(
          ...(unset ? [h("option", { value: "", disabled: true }, tr(uiLang(), "location.notSet"))] : []),
          ...choices.map((m) =>
            h("option", { value: String(m) }, m === 1 ? ui("settings.oneMinute") : ui("settings.minutes", { n: m })),
          ),
        );
        timeSelect.dataset.key = key;
      }
      timeSelect.value = unset ? "" : String(t.minutes);
      timeSelect.dataset.terminal = t.id;
      // A terminal the rider reaches their own way has no estimate until they clear it.
      show(timeEstimate, using && t.ownTime && way !== "other");
    }

    show(hereBox, deps.location.supported);
    hereOn.checked = using;
    // Nothing current to go on and no grant to take a fix with: only a tap may ask (a held number is not current).
    const notYet = on && !denied && !st.attempting && (!using || (!st.usable && !st.fresh && st.access !== "granted"));
    setText(hereStatus, denied ? ui("settings.locationOff") : notYet ? ui("settings.notUsingYet") : "");
    show(hereHelp, denied);
    show(hereUse, notYet);
    // Off: one line. In use: everything location does, and the data's source.
    show(hereShort, !using);
    show($("s-exact"), using);
    exactOn.checked = deps.location.exact();
    show(hereAbout, using);

    showDirections();
  }

  /** `Directions open in`: the stored pick, else `Automatic (Apple Maps)` naming what this browser opens. */
  function showDirections() {
    directions.value = deps.prefs().directionsApp ?? "auto";
    setText(
      $("s-directions-auto"),
      ui("settings.automaticIs", { value: automaticDirectionsApp(deps.userAgent, uiLang()) }),
    );
  }

  /** The stepper: the box (kept while the rider types in it), `None` heard at 0, and the − and + limits. */
  function showBuffer(n: number) {
    if (document.activeElement !== buffer) buffer.value = String(n);
    buffer.setAttribute(
      "aria-valuetext",
      n === 0 ? ui("settings.none") : n === 1 ? ui("settings.oneMinute") : ui("settings.minutes", { n }),
    );
    bufferLess.disabled = n <= LIMITS.buffer[0];
    // A migrated buffer above the stepper's 30 is kept; + never goes past 30.
    bufferMore.disabled = n >= LIMITS.buffer[1];
  }

  function showTrips() {
    const m = deps.memory();
    const row = (w: EntryWords) =>
      h(
        "li",
        { class: "trip" },
        // One element for a screen reader, in the spoken form (the arrow is read as `to`).
        h("span", { class: "vh" }, w.spoken),
        h("span", { class: "trip-title", "aria-hidden": "true" }, w.title),
        h("span", { class: "trip-detail", "aria-hidden": "true" }, w.detail),
      );
    const sections = [...(m.pick ? [{ heading: ui("settings.choiceNow"), entries: [m.pick] }] : []), ...m.days].map(
      (d) => h("section", { class: "trip-day" }, h("h3", {}, d.heading), h("ul", {}, ...d.entries.map(row))),
    );
    tripsList.replaceChildren(...sections);
    setText(tripsEmpty, sections.length ? "" : ui("settings.noTrips"));
    forgetBtn.disabled = sections.length === 0;
    show(forgetConfirm, false);
  }

  // ----- Your timing: each acts at once -----
  for (const r of radios("s-pace"))
    r.addEventListener("change", () => {
      if (!r.checked) return;
      deps.set({ pace: r.value });
      showPace(true);
    });
  const readBuffer = () => {
    const n = Math.round(Number(buffer.value));
    if (buffer.value.trim() === "" || !Number.isFinite(n)) return;
    deps.set({ bufferMinutes: Math.min(LIMITS.buffer[1], Math.max(LIMITS.buffer[0], n)) });
  };
  buffer.addEventListener("input", () => {
    readBuffer();
    showBuffer(deps.prefs().bufferMinutes);
  });
  buffer.addEventListener("change", () => {
    readBuffer();
    buffer.value = String(deps.prefs().bufferMinutes);
  });
  const step = (by: number) => {
    const n = deps.prefs().bufferMinutes;
    // + stops at the stepper's 30; − steps down by one from any stored value (a migrated 45 gives 44, as on the apps).
    const next = by > 0 ? Math.max(n, Math.min(LIMITS.buffer[1], n + by)) : Math.max(LIMITS.buffer[0], n + by);
    if (next !== n) deps.set({ bufferMinutes: next });
    buffer.value = String(deps.prefs().bufferMinutes);
    showBuffer(deps.prefs().bufferMinutes);
  };
  bufferLess.addEventListener("click", () => {
    step(-1);
  });
  bufferMore.addEventListener("click", () => {
    step(1);
  });
  for (const r of radios("s-getting"))
    r.addEventListener("change", () => {
      if (!r.checked || !GETTING_THERE.some((g) => g.id === r.value)) return;
      // The trip's FROM's own choice (the label names it); with no trip on screen, the default.
      const t = deps.terminal();
      if (t) deps.setWay(t.id, r.value as GettingThere);
      else deps.set({ gettingThere: r.value as GettingThere, gettingThereAsked: true });
      showTiming();
    });
  timeSelect.addEventListener("change", () => {
    const id = timeSelect.dataset.terminal;
    const minutes = Number(timeSelect.value);
    const t = deps.terminal();
    if (!id || timeSelect.value === "" || !Number.isFinite(minutes) || t?.id !== id) return;
    deps.setTerminal(id, { typedMinutes: minutes, ownTime: t.ownTime });
    showTiming();
  });
  timeEstimate.addEventListener("click", () => {
    const t = deps.terminal();
    if (!t) return;
    // The time stays as the usual time; only "my own way" is cleared.
    deps.setTerminal(t.id, { typedMinutes: t.minutes, ownTime: false });
    showTiming();
    gettingBox.focus();
  });
  directions.addEventListener("change", () => {
    const v = directions.value;
    // Automatic stores nothing: the key goes.
    deps.set({ directionsApp: isDirectionsChoice(v) ? v : undefined });
    showDirections();
  });
  $("s-moved-ok").addEventListener("click", () => {
    deps.set({ moved: null });
    showTiming();
    (paceBox.hidden ? buffer : (radios("s-pace").find((r) => r.checked) ?? buffer)).focus();
  });

  hereOn.addEventListener("change", () => {
    // First, inside this tap: the browser may ask only now.
    deps.location.toggle(hereOn.checked);
    showTiming();
  });
  exactOn.addEventListener("change", () => {
    deps.location.setExact(exactOn.checked);
  });
  hereUse.addEventListener("click", () => {
    deps.location.useMyLocation();
    showTiming();
    hereOn.focus();
  });

  // ----- Trips WhenBoat remembers -----
  $("s-trips", HTMLDetailsElement).addEventListener("toggle", showTrips);
  forgetBtn.addEventListener("click", () => {
    show(forgetConfirm, true);
    $("s-forget-no").focus();
  });
  $("s-forget-no").addEventListener("click", () => {
    show(forgetConfirm, false);
    forgetBtn.focus();
  });
  $("s-forget-yes").addEventListener("click", () => {
    deps.forget();
    showTrips(); // the empty state is a status: it is announced
    $("s-trips", HTMLDetailsElement).querySelector("summary")?.focus();
  });

  // ----- Display -----
  const langSelect = $("s-lang", HTMLSelectElement);
  /** `Automatic (Español)`: what Automatic picks in this browser now. */
  function showLanguage() {
    langSelect.value = deps.language.choice();
    const auto = deps.language.choice() === "auto" ? uiLang() : null;
    setText(
      $("s-lang-auto"),
      auto ? ui("settings.automaticIs", { value: LANGUAGE_NAMES[auto] }) : ui("settings.automatic"),
    );
  }
  langSelect.addEventListener("change", () => {
    const v = langSelect.value;
    if (!isLangChoice(v)) return;
    deps.language.set(v);
    showLanguage();
    showClock();
    showTiming();
    showTrips();
    setText($("s-timetable"), deps.timetable());
  });
  /** `Automatic (12-hour)`, in the page's language, with the system's clock named inside it. */
  function showClock() {
    const auto = h(
      "span",
      { id: "s-clock-auto" },
      deps.systemClock === "h24" ? ui("settings.h24") : ui("settings.h12"),
    );
    const [before = "", after = ""] = ui("settings.automaticIs", { value: "\u0000" }).split("\u0000");
    $("s-clock-auto-label").replaceChildren(before, auto, after);
  }
  for (const r of radios("s-clock"))
    r.addEventListener("change", () => {
      if (r.checked) deps.set({ clock: r.value as ClockPref });
    });
  // The page's own pause control for the track's drift and bob.
  waveMotion.addEventListener("change", () => {
    deps.set({ waveMotion: waveMotion.checked });
  });
  mapLight.addEventListener("change", () => {
    const v = mapLight.value;
    deps.set({ mapLight: isMapLight(v) ? v : undefined });
  });
  mapWeather.addEventListener("change", () => {
    deps.set({ mapWeather: mapWeather.checked });
  });
  shareRoutes?.addEventListener("change", () => {
    deps.set({ telemetry: shareRoutes.checked });
  });

  const resetConfirm = $("s-reset-confirm");
  $("s-reset").addEventListener("click", () => {
    show(resetConfirm, true);
    $("s-reset-no").focus();
  });
  $("s-reset-no").addEventListener("click", () => {
    show(resetConfirm, false);
    $("s-reset").focus();
  });
  $("s-reset-yes").addEventListener("click", () => {
    deps.reset();
  });

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    dlg.close("done");
  });
  for (const b of dlg.querySelectorAll("[data-close]")) {
    b.addEventListener("click", () => {
      dlg.close("done");
    });
  }

  function open(focus?: SettingsFocus) {
    const p = deps.prefs();
    for (const r of radios("s-clock")) r.checked = r.value === p.clock;
    showClock();
    showLanguage();
    waveMotion.checked = p.waveMotion;
    mapLight.value = p.mapLight ?? "day";
    mapWeather.checked = p.mapWeather === true;
    if (shareRoutes) {
      shareRoutes.checked = p.telemetry;
      show($("s-gpc"), deps.gpc);
    }
    setText($("s-timetable"), deps.timetable());
    setText(paceHeard, "");
    showTiming();
    showTrips();
    show(resetConfirm, false);
    dlg.showModal();
    if (focus === "moved" && !movedBox.hidden) movedBox.focus();
    else if (focus === "getting-there" && !gettingBox.hidden)
      (radios("s-getting").find((r) => r.checked) ?? gettingBox).focus();
    else if (focus === "time" && !timeBox.hidden) timeSelect.focus();
  }

  /** The location session changed (a fix, a no, the grant): the open dialog follows. */
  function locationChanged() {
    if (dlg.open) showTiming();
  }

  return { open, locationChanged };
}
