// Settings dialog: edits a working copy of the preferences and writes it to
// localStorage only on Save. Out of the reading path; nothing here is ever
// placed in a URL. A commute the engine's validateCommute() rejects can't be
// saved: the dialog shows the engine's messages and stays open.

import { TELEMETRY_AVAILABLE } from "../config";
import { validateCommute } from "../engine/direction";
import type { Clock } from "../engine/types";
import { $, h, one, setText, show } from "./dom";
import {
  cleanLabel,
  DEFAULT_PARKING_MINUTES,
  type Leg,
  legTotal,
  LIMITS,
  migratePrefs,
  newCommute,
  type Prefs,
  type SavedCommute,
} from "./prefs";

export interface SettingsDeps {
  prefs(): Prefs;
  save(p: Prefs): void;
  /** Removes everything WhenBoat stored in this browser (route counts, being opt-in, end up off). */
  reset(): void;
  terminals(): { id: string; name: string; shortName: string }[];
  /** Suggested pair for "Add a commute": the route on screen. */
  suggest(): { home: string; work: string } | null;
  systemClock: Clock;
  /** The browser sends Global Privacy Control (noted under the route-count switch, when a build has one). */
  gpc: boolean;
  /** About: which timetable this browser has (`timetableAbout()`), read when the dialog opens. */
  timetable(): string;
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
  let draft: Prefs = deps.prefs();
  let selected: string | null = null;

  const short = (id: string) => deps.terminals().find((t) => t.id === id)?.shortName ?? id;
  const commute = (): SavedCommute | undefined => draft.commutes.find((c) => c.id === selected);
  const num = (el: HTMLInputElement, hi: number, dflt: number) => {
    const n = Math.round(Number(el.value));
    return el.value.trim() === "" || !Number.isFinite(n) ? dflt : Math.min(hi, Math.max(0, n));
  };

  function fillTerminalSelect(sel: HTMLSelectElement) {
    const ids = deps
      .terminals()
      .map((t) => t.id)
      .join("|");
    if (sel.dataset.ids === ids) return;
    sel.replaceChildren(...deps.terminals().map((t) => h("option", { value: t.id }, t.name)));
    sel.dataset.ids = ids;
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
      total: one(fs, '[data-f="total"]', HTMLElement),
    };
  }

  /** Drive only: the parking question, the extra minutes, and the total the engine will use. */
  function showDrive(key: "morning" | "evening", leg: Leg) {
    const i = legInputs(key);
    const drive = leg.mode === "drive";
    show(i.drive, drive);
    i.parkingYes.checked = drive && leg.includesParkingAndWalk === true;
    i.parkingNo.checked = drive && leg.includesParkingAndWalk === false;
    const adding = drive && leg.includesParkingAndWalk === false;
    show(i.parkingField, adding);
    if (adding && document.activeElement !== i.parkingAndWalkMinutes)
      i.parkingAndWalkMinutes.value = String(leg.parkingAndWalkMinutes ?? DEFAULT_PARKING_MINUTES);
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
    home.value = c.home;
    work.value = c.work;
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
      i.parkingAndWalkMinutes.value = String(leg.parkingAndWalkMinutes ?? DEFAULT_PARKING_MINUTES);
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
    c.home = home.value;
    c.work = work.value;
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
        leg.includesParkingAndWalk = i.parkingYes.checked ? true : i.parkingNo.checked ? false : null;
        leg.parkingAndWalkMinutes =
          leg.includesParkingAndWalk === false
            ? num(i.parkingAndWalkMinutes, LIMITS.parking[1], leg.parkingAndWalkMinutes ?? DEFAULT_PARKING_MINUTES)
            : null;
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

  form.addEventListener("change", syncFaces);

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
    showEditor();
    $("s-browse-access", HTMLInputElement).value = String(draft.browse.accessMinutes);
    $("s-browse-margin", HTMLInputElement).value = String(draft.browse.marginMinutes);
    for (const r of form.querySelectorAll<HTMLInputElement>('input[name="s-clock"]'))
      r.checked = r.value === draft.clock;
    setText($("s-clock-auto"), deps.systemClock === "h24" ? "24-hour" : "12-hour");
    if (shareRoutes) {
      shareRoutes.checked = draft.telemetry;
      show($("s-gpc"), deps.gpc);
    }
    setText($("s-timetable"), deps.timetable());
    show(resetConfirm, false);
    dlg.showModal();
  }

  return { open };
}
