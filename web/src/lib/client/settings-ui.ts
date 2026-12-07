// Settings dialog: edits a working copy of the preferences and writes it to
// localStorage only on Save. Out of the reading path; nothing here is ever
// placed in a URL. A commute the engine's validateCommute() rejects can't be
// saved: the dialog shows the engine's messages and stays open.

import { TELEMETRY_AVAILABLE } from "../config";
import { validateCommute } from "../engine/direction";
import type { Clock } from "../engine/types";
import { $, h, one, setText, show } from "./dom";
import { commuteUsual, largestLine, parkingDefault } from "./driver-defaults";
import type { HereStatus } from "./here-session";
import {
  cleanLabel,
  type Leg,
  legTotal,
  LIMITS,
  migratePrefs,
  newCommute,
  type Prefs,
  type SavedCommute,
} from "./prefs";
import { byName } from "./route";

export interface SettingsDeps {
  prefs(): Prefs;
  save(p: Prefs): void;
  /** Removes everything WhenBoat stored in this browser (route counts, being opt-in, end up off). */
  reset(): void;
  terminals(): { id: string; name: string; shortName: string }[];
  /**
   * A saved terminal id as the board's catalog names it now
   * (`retired[].replacedBy`), or null when it's gone with no replacement.
   */
  resolve(id: string): string | null;
  /** A terminal's short name from any catalog the page knows: one gone for good still reads as a name. */
  formerShortName(id: string): string | null;
  /** The same, its full name (what a terminal picker shows). */
  formerName(id: string): string | null;
  /** Suggested pair for "Add a commute": the route on screen. */
  suggest(): { home: string; work: string } | null;
  systemClock: Clock;
  /** The browser sends Global Privacy Control (noted under the route-count switch, when a build has one). */
  gpc: boolean;
  /** About: which timetable this browser has (`timetableAbout()`), read when the dialog opens. */
  timetable(): string;
  /** The Wave motion switch's tap: saved at once, and the track follows at once. */
  waveMotion(on: boolean): void;
  /** From where you are: the in-memory location session (here-session.ts). */
  location: {
    /** The browser has the Geolocation API in a secure context; without it there's no section. */
    supported: boolean;
    /**
     * The switch's tap: on asks for a fix now (inside this tap, the only way
     * the browser may ask); off drops everything in memory. Either way the
     * switch is saved at once.
     */
    toggle(on: boolean): void;
    /** `Use my location`: a fix from a tap. */
    useMyLocation(): void;
    status(): HereStatus;
    /** The travel table's usual parking for the terminal the rider browses from, once loaded. */
    usualParking(): number | null;
  };
}

const NEW = "__new";

export function createSettings(deps: SettingsDeps) {
  const dlg = $("settings", HTMLDialogElement);
  const form = $("settings-form", HTMLFormElement);
  const pick = $("s-commute", HTMLSelectElement);
  const editor = $("s-editor");
  const home = $("s-home", HTMLSelectElement);
  const work = $("s-work", HTMLSelectElement);
  const isDefault = $("s-default", HTMLInputElement);
  const errorsBox = $("s-errors");
  const errorsList = $("s-errors-list");
  // The route-count switch exists only in a build with route counts (none in v1).
  const shareRoutes = TELEMETRY_AVAILABLE ? $("s-telemetry", HTMLInputElement) : null;
  // From where you are.
  const hereBox = $("s-here", HTMLFieldSetElement);
  const hereOn = $("s-here-on", HTMLInputElement);
  const hereMore = $("s-here-more");
  const hereStatus = $("s-here-status-text");
  const hereHelp = $("s-here-status-help");
  const hereUse = $("s-here-use", HTMLButtonElement);
  const parkingField = $("s-here-parking-field");
  const parking = $("s-here-parking", HTMLInputElement);
  const waveMotion = $("s-wave-motion", HTMLInputElement);
  const modeInputs = () => [...form.querySelectorAll<HTMLInputElement>('input[name="s-here-mode"]')];
  let draft: Prefs = deps.prefs();
  let selected: string | null = null;

  /** A saved terminal as the catalog names it now: a renamed one under its new id, a gone one as saved. */
  const current = (id: string) => deps.resolve(id) ?? id;
  const short = (id: string) =>
    deps.terminals().find((t) => t.id === current(id))?.shortName ?? deps.formerShortName(id) ?? id;
  const commute = (): SavedCommute | undefined => draft.commutes.find((c) => c.id === selected);
  const num = (el: HTMLInputElement, hi: number, dflt: number) => {
    const n = Math.round(Number(el.value));
    return el.value.trim() === "" || !Number.isFinite(n) ? dflt : Math.min(hi, Math.max(0, n));
  };

  /** The catalog's terminals, in the route pickers' order (`byName`), never the static page's list. */
  function fillTerminalSelect(sel: HTMLSelectElement) {
    const list = byName(deps.terminals());
    const ids = list.map((t) => t.id).join("|");
    if (sel.dataset.ids === ids) return;
    sel.replaceChildren(...list.map((t) => h("option", { value: t.id }, t.name)));
    sel.dataset.ids = ids;
  }

  /**
   * Selects a commute's saved terminal. One the catalog no longer lists
   * (retired with no replacement) has no option, and the picker's face
   * would be blank: it gets its own option, by its former name (the saved
   * id when no catalog the page has knows it any more), selected and
   * disabled (it can be kept, as readEditor does, but not chosen again),
   * and gone as soon as another terminal is picked or another commute is
   * shown.
   */
  function selectTerminal(sel: HTMLSelectElement, saved: string) {
    sel.querySelector("option[data-former]")?.remove();
    const id = current(saved);
    if (!deps.terminals().some((t) => t.id === id)) {
      const name = deps.formerName(saved) ?? deps.formerShortName(saved) ?? saved;
      sel.prepend(h("option", { value: saved, disabled: true, "data-former": "" }, name));
    }
    sel.value = id;
  }

  function fillPicker() {
    const opts = draft.commutes.map((c) => h("option", { value: c.id }, `${short(c.home)} ⇄ ${short(c.work)}`));
    if (!draft.commutes.length) opts.unshift(h("option", { value: "" }, "None yet"));
    opts.push(h("option", { value: NEW }, "Add a commute…"));
    pick.replaceChildren(...opts);
    pick.value = selected ?? "";
    syncFaces();
  }

  /**
   * Each terminal picker is a native select laid over a face that shows the
   * chosen option's full text and wraps, so a terminal name is never cut off
   * ("Alameda Seaplane Lagoon Ferry Terminal" at any width or text size).
   */
  function syncFaces() {
    for (const face of form.querySelectorAll<HTMLElement>("[data-face-for]")) {
      const sel = $(face.dataset.faceFor ?? "", HTMLSelectElement);
      setText(face, sel.selectedOptions[0]?.text ?? "");
    }
  }

  function legInputs(key: "morning" | "evening") {
    const fs = one(form, `[data-leg="${key}"]`, HTMLFieldSetElement);
    const input = (name: string) => one(fs, `[data-f="${name}"]`, HTMLInputElement);
    return {
      placeLabel: input("placeLabel"),
      mode: one(fs, '[data-f="mode"]', HTMLSelectElement),
      minutes: input("minutes"),
      marginMinutes: input("marginMinutes"),
      start: input("start"),
      end: input("end"),
      drive: one(fs, '[data-f="drive"]', HTMLFieldSetElement),
      parkingYes: input("parkingYes"),
      parkingNo: input("parkingNo"),
      parkingField: one(fs, '[data-f="parkingField"]', HTMLElement),
      parkingAndWalkMinutes: input("parkingAndWalkMinutes"),
      usual: one(fs, '[data-f="usual"]', HTMLElement),
      line: one(fs, '[data-f="line"]', HTMLElement),
      total: one(fs, '[data-f="total"]', HTMLElement),
    };
  }

  /** The terminal a leg's boats leave from, as the catalog names it now: home in the morning, work in the evening. */
  const legFrom = (key: "morning" | "evening"): string | null => {
    const c = commute();
    return c ? current(key === "morning" ? c.home : c.work) : null;
  };
  /** Where a leg's `Parking and walk to the gate` starts: its terminal's usual minutes (never under 5). */
  const legParking = (key: "morning" | "evening") => parkingDefault(legFrom(key));

  /**
   * Drive only: the parking question, the extra minutes, and the total the
   * engine will use. Two quiet help lines, the same words on every platform
   * ("Driver defaults"; draft copy, owner to confirm), only at a terminal
   * with approved driver defaults: its usual parking when the rider's own
   * number is under it (a saved number is never rewritten), and the
   * boarding-line allowance the engine adds on its busy boats, which has no
   * control.
   */
  function showDrive(key: "morning" | "evening", leg: Leg) {
    const i = legInputs(key);
    const drive = leg.mode === "drive";
    const from = legFrom(key);
    const usual = commuteUsual(from);
    const line = largestLine(from);
    show(i.drive, drive);
    i.parkingYes.checked = drive && leg.includesParkingAndWalk === true;
    i.parkingNo.checked = drive && leg.includesParkingAndWalk === false;
    const adding = drive && leg.includesParkingAndWalk === false;
    show(i.parkingField, adding);
    if (adding && document.activeElement !== i.parkingAndWalkMinutes)
      i.parkingAndWalkMinutes.value = String(leg.parkingAndWalkMinutes ?? legParking(key));
    const under = adding && usual !== null && (leg.parkingAndWalkMinutes ?? usual) < usual;
    setText(i.usual, under && from ? `WhenBoat’s usual for ${short(from)} is ${usual} min.` : "");
    show(i.usual, under);
    const lined = adding && line > 0 && (leg.parkingAndWalkMinutes ?? 1) > 0;
    setText(i.line, lined && from ? `Busy boats from ${short(from)} get ${line} min more for the boarding line.` : "");
    show(i.line, lined);
    setText(i.total, adding ? `WhenBoat counts ${leg.accessMinutes} min to the terminal.` : "");
  }

  /** The engine's validateCommute() messages for the selected commute; saving is blocked while any show. */
  function showErrors(): string[] {
    const c = commute();
    const errors = c ? validateCommute(c) : [];
    const key = errors.join("\n");
    if (errorsList.dataset.text !== key) {
      errorsList.replaceChildren(...errors.map((e) => h("li", {}, e)));
      errorsList.dataset.text = key;
    }
    show(errorsBox, errors.length > 0);
    return errors;
  }

  function showEditor() {
    const c = commute();
    show(editor, !!c);
    if (!c) return;
    fillTerminalSelect(home);
    fillTerminalSelect(work);
    selectTerminal(home, c.home);
    selectTerminal(work, c.work);
    for (const box of form.querySelectorAll<HTMLInputElement>('input[name="s-day"]'))
      box.checked = c.days.includes(Number(box.value));
    for (const key of ["morning", "evening"] as const) {
      const i = legInputs(key);
      const leg = c[key];
      i.placeLabel.value = leg.placeLabel;
      i.mode.value = leg.mode;
      i.minutes.value = String(leg.minutes);
      i.marginMinutes.value = String(leg.marginMinutes);
      i.start.value = leg.start;
      i.end.value = leg.end;
      i.parkingAndWalkMinutes.value = String(leg.parkingAndWalkMinutes ?? legParking(key));
      delete i.parkingAndWalkMinutes.dataset.touched;
      showDrive(key, leg);
    }
    isDefault.checked = draft.defaultCommuteId === c.id;
    syncFaces();
    showErrors();
  }

  /** Copy the editor's fields into the draft commute. */
  function readEditor() {
    const c = commute();
    if (!c) return;
    // A terminal the catalog no longer lists has no option, so its picker
    // reads "": the saved id stays (never a blank that would drop the commute).
    c.home = home.value || c.home;
    c.work = work.value || c.work;
    // No days checked stays empty, so validation can say so instead of
    // silently keeping the old days.
    c.days = [...form.querySelectorAll<HTMLInputElement>('input[name="s-day"]:checked')].map((b) => Number(b.value));
    for (const key of ["morning", "evening"] as const) {
      const i = legInputs(key);
      const leg = c[key];
      leg.placeLabel = cleanLabel(i.placeLabel.value);
      leg.mode = i.mode.value as Leg["mode"];
      leg.minutes = num(i.minutes, LIMITS.access[1], leg.minutes);
      leg.marginMinutes = num(i.marginMinutes, LIMITS.margin[1], leg.marginMinutes);
      leg.start = i.start.value || leg.start;
      leg.end = i.end.value || leg.end;
      if (leg.mode === "drive") {
        // "No, add minutes" just chosen and the minutes never typed: the
        // terminal's usual, as the pickers stand now (the hidden field may
        // still hold another terminal's).
        const fresh = leg.includesParkingAndWalk !== false && i.parkingAndWalkMinutes.dataset.touched !== "1";
        leg.includesParkingAndWalk = i.parkingYes.checked ? true : i.parkingNo.checked ? false : null;
        leg.parkingAndWalkMinutes =
          leg.includesParkingAndWalk !== false
            ? null
            : fresh
              ? legParking(key)
              : num(i.parkingAndWalkMinutes, LIMITS.parking[1], leg.parkingAndWalkMinutes ?? legParking(key));
      } else {
        leg.includesParkingAndWalk = null;
        leg.parkingAndWalkMinutes = null;
      }
      // Store the engine's total, the minutes every leave time is computed from.
      leg.accessMinutes = legTotal(leg).totalMinutes;
    }
    if (isDefault.checked) draft.defaultCommuteId = c.id;
    else if (draft.defaultCommuteId === c.id) draft.defaultCommuteId = null;
  }

  function readGeneral() {
    draft.browse.accessMinutes = num(
      $("s-browse-access", HTMLInputElement),
      LIMITS.access[1],
      draft.browse.accessMinutes,
    );
    draft.browse.marginMinutes = num(
      $("s-browse-margin", HTMLInputElement),
      LIMITS.margin[1],
      draft.browse.marginMinutes,
    );
    const clock = form.querySelector<HTMLInputElement>('input[name="s-clock"]:checked')?.value;
    if (clock === "auto" || clock === "h12" || clock === "h24") draft.clock = clock;
    if (shareRoutes) draft.telemetry = shareRoutes.checked;
  }

  /**
   * The section as the draft and the session say: the switch, its status
   * row, the browsing mode, and for Drive the parking minutes (the
   * terminal's usual value until the rider sets one). The status row:
   * - `Location is off for WhenBoat` (the apps' words) when the browser
   *   blocks the site, or answers no while it reports the grant `granted`
   *   (the device or the browser itself is blocking location); on the web a
   *   help line instead of `Open Settings`, which a page can't open;
   * - `Not using your location yet` with `Use my location` whenever no
   *   automatic fix may be taken (the grant reads `prompt` or unknown: a new
   *   visit in Safari, a lapsed "Allow this time", a dismissed prompt, a
   *   temporary grant the browser doesn't report) and there's no usable band
   *   for the route on screen, so a rider is never left on an old fix or a
   *   hold with no way back but the switch.
   */
  function showHere() {
    show(hereBox, deps.location.supported);
    if (!deps.location.supported) return;
    const on = draft.estimateFromLocation;
    hereOn.checked = on;
    show(hereMore, on);
    const st = deps.location.status();
    const denied = on && (st.access === "denied" || (st.refused && st.access === "granted"));
    const notYet = on && !denied && !st.attempting && !st.usable && st.access !== "granted";
    setText(hereStatus, denied ? "Location is off for WhenBoat" : notYet ? "Not using your location yet" : "");
    show(hereHelp, denied);
    show(hereUse, notYet);
    for (const r of modeInputs()) r.checked = r.value === draft.browse.mode;
    const value = draft.browse.parkingMinutes ?? deps.location.usualParking();
    show(parkingField, on && draft.browse.mode === "drive" && value !== null);
    if (value !== null && document.activeElement !== parking) parking.value = String(value);
  }

  hereOn.addEventListener("change", () => {
    // First, inside this tap: the browser may ask only now. The switch is
    // saved at once (as in the apps), so Cancel or Escape doesn't undo it.
    deps.location.toggle(hereOn.checked);
    draft.estimateFromLocation = hereOn.checked;
    showHere();
  });
  // The page's own pause control for the track's drift and bob: it acts and is
  // saved at once (as in the apps), so Cancel or Escape doesn't undo it.
  waveMotion.addEventListener("change", () => {
    draft.waveMotion = waveMotion.checked;
    deps.waveMotion(waveMotion.checked);
  });
  hereUse.addEventListener("click", () => {
    deps.location.useMyLocation();
    showHere();
    hereOn.focus();
  });
  for (const r of modeInputs())
    r.addEventListener("change", () => {
      if (r.checked) draft.browse.mode = r.value === "drive" ? "drive" : "walk";
      showHere();
    });
  // Stored as null until the rider sets it: until then the terminal's usual value applies.
  parking.addEventListener("input", () => {
    if (parking.value.trim() === "") return;
    draft.browse.parkingMinutes = num(parking, LIMITS.parking[1], draft.browse.parkingMinutes ?? 0);
  });

  pick.addEventListener("change", () => {
    readEditor();
    if (pick.value === NEW) {
      const s = deps.suggest() ?? { home: deps.terminals()[1]?.id ?? "", work: deps.terminals()[0]?.id ?? "" };
      const c = newCommute(s.home, s.work);
      draft.commutes.push(c);
      draft.defaultCommuteId ??= c.id;
      selected = c.id;
    } else selected = pick.value || null;
    fillPicker();
    showEditor();
  });

  // Another terminal picked: the former one's option (selectTerminal) goes.
  for (const sel of [home, work])
    sel.addEventListener("change", () => {
      const former = sel.querySelector<HTMLOptionElement>("option[data-former]");
      if (former && !former.selected) former.remove();
    });
  form.addEventListener("change", syncFaces);

  // Minutes the rider typed are theirs: a later terminal change never replaces them with a default.
  editor.addEventListener("input", (e) => {
    const el = e.target;
    if (el instanceof HTMLInputElement && el.dataset.f === "parkingAndWalkMinutes") el.dataset.touched = "1";
  });
  editor.addEventListener("change", () => {
    readEditor();
    fillPicker(); // labels follow terminal changes
    const c = commute();
    if (c) for (const key of ["morning", "evening"] as const) showDrive(key, c[key]);
    showErrors();
  });

  $("s-delete").addEventListener("click", () => {
    draft.commutes = draft.commutes.filter((c) => c.id !== selected);
    if (draft.defaultCommuteId === selected) draft.defaultCommuteId = draft.commutes[0]?.id ?? null;
    selected = draft.commutes[0]?.id ?? null;
    fillPicker();
    showEditor();
    pick.focus();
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
    readEditor();
    readGeneral();
    // Saving is blocked until every commute passes validateCommute(); show
    // the first one that doesn't, with the engine's messages.
    const invalid = draft.commutes.find((c) => validateCommute(c).length > 0);
    if (invalid) {
      if (invalid.id !== selected) {
        selected = invalid.id;
        fillPicker();
        showEditor();
      }
      showErrors();
      errorsBox.focus();
      return;
    }
    deps.save(migratePrefs(draft));
    dlg.close("saved");
  });
  for (const b of dlg.querySelectorAll("[data-close]")) {
    b.addEventListener("click", () => {
      dlg.close("cancel");
    });
  }

  function open() {
    draft = structuredClone(deps.prefs());
    selected = draft.defaultCommuteId ?? draft.commutes[0]?.id ?? null;
    fillPicker();
    // Filled on every open, commute or not: the catalog may have changed since the page was built.
    fillTerminalSelect(home);
    fillTerminalSelect(work);
    showEditor();
    $("s-browse-access", HTMLInputElement).value = String(draft.browse.accessMinutes);
    $("s-browse-margin", HTMLInputElement).value = String(draft.browse.marginMinutes);
    for (const r of form.querySelectorAll<HTMLInputElement>('input[name="s-clock"]'))
      r.checked = r.value === draft.clock;
    setText($("s-clock-auto"), deps.systemClock === "h24" ? "24-hour" : "12-hour");
    waveMotion.checked = draft.waveMotion;
    if (shareRoutes) {
      shareRoutes.checked = draft.telemetry;
      show($("s-gpc"), deps.gpc);
    }
    setText($("s-timetable"), deps.timetable());
    showHere();
    show(resetConfirm, false);
    dlg.showModal();
  }

  /** The location session changed (a fix, a no, the grant): the open dialog's section follows. */
  function locationChanged() {
    if (dlg.open) showHere();
  }

  return { open, locationChanged };
}
