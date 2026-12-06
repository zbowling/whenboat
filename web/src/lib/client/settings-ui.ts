// Settings dialog: edits a working copy of the preferences and writes it to
// localStorage only on Save. Out of the reading path; nothing here is ever
// placed in a URL.

import type { Clock } from "../engine/types";
import { $, h, one, setText, show } from "./dom";
import { type Leg, type Prefs, type SavedCommute, cleanLabel, LIMITS, migratePrefs, newCommute } from "./prefs";

export interface SettingsDeps {
  prefs(): Prefs;
  save(p: Prefs): void;
  reset(): void;
  terminals(): { id: string; name: string; shortName: string }[];
  /** Suggested pair for "Add a commute": the route on screen. */
  suggest(): { home: string; work: string } | null;
  systemClock: Clock;
  gpc: boolean;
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
  }

  function legInputs(key: "morning" | "evening") {
    const fs = one(form, `[data-leg="${key}"]`, HTMLFieldSetElement);
    const input = (name: keyof Leg) => one(fs, `[data-f="${name}"]`, HTMLInputElement);
    return {
      placeLabel: input("placeLabel"),
      mode: one(fs, '[data-f="mode"]', HTMLSelectElement),
      accessMinutes: input("accessMinutes"),
      marginMinutes: input("marginMinutes"),
      start: input("start"),
      end: input("end"),
    };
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
      i.accessMinutes.value = String(leg.accessMinutes);
      i.marginMinutes.value = String(leg.marginMinutes);
      i.start.value = leg.start;
      i.end.value = leg.end;
    }
    isDefault.checked = draft.defaultCommuteId === c.id;
  }

  /** Copy the editor's fields into the draft commute. */
  function readEditor() {
    const c = commute();
    if (!c) return;
    c.home = home.value;
    c.work = work.value;
    const days = [...form.querySelectorAll<HTMLInputElement>('input[name="s-day"]:checked')].map((b) =>
      Number(b.value),
    );
    c.days = days.length ? days : c.days;
    for (const key of ["morning", "evening"] as const) {
      const i = legInputs(key);
      const leg = c[key];
      leg.placeLabel = cleanLabel(i.placeLabel.value);
      leg.mode = i.mode.value as Leg["mode"];
      leg.accessMinutes = num(i.accessMinutes, LIMITS.access[1], leg.accessMinutes);
      leg.marginMinutes = num(i.marginMinutes, LIMITS.margin[1], leg.marginMinutes);
      leg.start = i.start.value || leg.start;
      leg.end = i.end.value || leg.end;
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
    draft.telemetry = $("s-telemetry", HTMLInputElement).checked;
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

  editor.addEventListener("change", () => {
    readEditor();
    fillPicker(); // labels follow terminal changes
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
    $("s-telemetry", HTMLInputElement).checked = draft.telemetry;
    show($("s-gpc"), deps.gpc);
    show(resetConfirm, false);
    dlg.showModal();
  }

  return { open };
}
