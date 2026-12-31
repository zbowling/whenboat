// The "Remind me to leave" sheet. Every figure it shows comes from the
// engine's planReminder(); arming requires a click, which also unlocks audio
// (unless the rider picked Quiet). Its travel minutes start at the engine's
// sheetAccessMinutes(): today's default, moved earlier only by the main
// screen's from-here hold (docs/domain/travel-time.md, "The reminder
// sheet"), with the band label and attribution under them while they're the
// default. A boat the main screen says can't be reached in time keeps that
// explanation here (the engine's sheetCannotLine), never `Time to leave now`.
// Arming saves minutes only, never a position, band or hold.

import { alternativeLabel } from "../engine/labels";
import {
  type ReminderPlan,
  planReminder,
  sameSailing,
  sheetAccessMinutes,
  sheetCannotLine,
  sheetUnlisted,
} from "../engine/reminder";
import { absoluteDate, fullTime, localDate } from "../engine/time";
import type { Here } from "../engine/travel";
import type { Clock, DepartureBoard, FootnoteSegment, Plan, TerminalRef } from "../engine/types";
import { type ArmedAlert, alertFromPlan, primeAudio } from "./alert";
import { $, bellIcon, h, pieces, setText, show } from "./dom";
import { keepDots, keepTimes } from "./model";
import { LIMITS } from "./prefs";
import { ui, uiLang } from "./i18n";

export interface SheetDeps {
  board(from: TerminalRef, to: TerminalRef, now: number): DepartureBoard;
  plan(from: string, to: string): Plan;
  /**
   * A terminal id as the timetable that answers now names it (main.ts
   * `resolveId`, like every saved id), or null when it is gone for good.
   */
  resolve(id: string): TerminalRef | null;
  /** The main screen's in-memory `here`, only while it shows this route; null otherwise. */
  here(from: string, to: string): Here | null;
  clock(): Clock;
  alert(): ArmedAlert | null;
  arm(a: ArmedAlert): void;
  cancel(): void;
  horn: HTMLAudioElement;
}

export function createReminderSheet(deps: SheetDeps) {
  const dlg = $("reminder", HTMLDialogElement);
  const access = $("r-access", HTMLInputElement);
  const margin = $("r-margin", HTMLInputElement);
  const armBtn = $("r-arm", HTMLButtonElement);
  const cancelBtn = $("r-cancel", HTMLButtonElement);
  const confirm = $("r-confirm");
  const message = $("r-message");
  const block = $("r-block");
  const form = $("reminder-form", HTMLFormElement);
  const hereCaption = $("r-here-caption");
  const captionHeard = $("r-here-caption-heard");
  const captionShown = $("r-here-caption-shown");
  /** The sheet's one timer: its own alert time (see update). */
  let wake = 0;
  /** The minutes the sheet opened with: the caption shows only while the stepper still says them. */
  let defaultMinutes: string | null = null;
  /**
   * The sheet's sailing. `serviceDate` and `scheduled` (its timetable
   * departure) are as last seen (on the board, or saved with the alert), kept
   * so that a new timetable that renames its trip is followed to the same
   * boat, and one that drops it still lets the sheet offer the boats after it.
   */
  let ctx: {
    from: TerminalRef;
    to: TerminalRef;
    sailingId: string;
    serviceDate: string | null;
    scheduled: number | null;
  } | null = null;

  const minutes = (el: HTMLInputElement, hi: number) => Math.min(hi, Math.max(0, Math.round(Number(el.value) || 0)));
  const soundInputs = () => [...form.querySelectorAll<HTMLInputElement>('input[name="r-sound"]')];
  const pickedSound = (): "horn" | "quiet" =>
    soundInputs().find((r) => r.checked)?.value === "quiet" ? "quiet" : "horn";
  const minutesNow = () => ({
    // A default over the stepper's top counts in full: cut down, the alert would come later.
    accessMinutes: minutes(access, Math.max(LIMITS.total[1], Number(defaultMinutes))),
    marginMinutes: minutes(margin, LIMITS.margin[1]),
  });

  /** The outcome line: a filled bell only once an alert is really armed. */
  function setConfirm(text: string, armed = false) {
    if (confirm.dataset.text === `${text}|${armed}`) return;
    confirm.replaceChildren(...(text ? [armed ? bellIcon(true) : "", text] : []));
    confirm.dataset.text = `${text}|${armed}`;
  }

  function compute(
    now: number,
    sound: "horn" | "quiet" = "horn",
  ): { board: DepartureBoard; plan: ReminderPlan } | null {
    if (!ctx) return null;
    // A new timetable may have renamed a terminal while the sheet is open:
    // the sheet follows it, as the stored alert does (main.ts followTerminals),
    // and `follow` then finds the boat by its day and departure. A terminal
    // gone for good stays as opened (its sailings really are gone).
    const from = deps.resolve(ctx.from.id);
    const to = deps.resolve(ctx.to.id);
    if (from && to && from.id !== to.id) {
      ctx.from = from;
      ctx.to = to;
    }
    const board = deps.board(ctx.from, ctx.to, now);
    follow(ctx, board);
    const plan = planReminder({
      board,
      sailingId: ctx.sailingId,
      now,
      plan: minutesNow(),
      sound,
      clock: deps.clock(),
      lang: uiLang(),
    });
    return { board, plan };
  }

  /**
   * Finds the sheet's sailing on this board, as reconcile finds a reminder's
   * (the engine's sameSailing): a new timetable that only renamed its trip
   * id leaves the sheet on the same boat, silently. Remembers what it saw.
   */
  function follow(c: NonNullable<typeof ctx>, board: DepartureBoard) {
    const s =
      c.serviceDate !== null && c.scheduled !== null
        ? sameSailing(board, { sailingId: c.sailingId, serviceDate: c.serviceDate, scheduled: c.scheduled })
        : board.sailings.find((x) => x.id === c.sailingId);
    if (!s) return;
    c.sailingId = s.id;
    c.serviceDate = s.serviceDate;
    c.scheduled = Date.parse(s.scheduledDeparture);
  }

  function armedHere(): ArmedAlert | null {
    const a = deps.alert();
    return a?.state === "armed" && a.sailingId === ctx?.sailingId ? a : null;
  }

  /**
   * The band label, `© OpenStreetMap contributors` (a link, opening in a new
   * tab) and demo markers, while the band set the default. Screen readers
   * hear the engine's spoken forms (`12 to 30 minutes' walk from here`,
   * `Copyright OpenStreetMap contributors`).
   */
  function drawCaption(segments: FootnoteSegment[]) {
    const drawn = pieces(
      segments.flatMap((s) => (s.text ? [{ text: s.text, spoken: s.spoken ?? s.text, url: s.url }] : [])),
    );
    setText(captionHeard, drawn.heard);
    captionShown.replaceChildren(...drawn.shown);
    syncCaption();
  }

  /** Shown (and describing the minutes) only while the stepper still says the default it explains. */
  function syncCaption() {
    const on = captionShown.childNodes.length > 0 && access.value === defaultMinutes;
    show(hereCaption, on);
    if (on) access.setAttribute("aria-describedby", hereCaption.id);
    else access.removeAttribute("aria-describedby");
  }

  /**
   * Redraws the sheet from the clock, the data and the main screen's fix as
   * they are now. The board's render calls it while the sheet is open; the
   * sheet's own timer covers the one instant the board doesn't wake for,
   * the alert time of the minutes typed here (then `Time to leave now`).
   */
  function update() {
    clearTimeout(wake);
    const now = Date.now();
    const r = compute(now);
    const c = ctx;
    if (!r || !c) return;
    const { board, plan } = r;
    const ck = deps.clock();
    setText($("r-from"), c.from.name);
    setText($("r-to"), c.to.name);
    if (c.scheduled !== null) {
      // `5:20 PM · Mon Dec 7` (components.md, "Reminder sheet"): the date, never "today".
      const dep = c.scheduled;
      setText(
        $("r-sailing"),
        `${fullTime(dep, board.timeZone, ck, uiLang())} · ${absoluteDate(localDate(dep, board.timeZone), uiLang())}`,
      );
    } else setText($("r-sailing"), "—");

    // The message area (a status region with the offered boats' buttons) is
    // rebuilt only when what it says changes: a redraw with the same words
    // must not announce them again or take the focus off a button.
    const said: HTMLElement[] = [];
    // The main screen's row says this boat can't be reached in time (travel-time.md,
    // "Interactions"): the sheet keeps saying so, whatever the stepper says.
    const cannot = sheetCannotLine({
      board,
      sailingId: c.sailingId,
      plan: deps.plan(c.from.id, c.to.id),
      here: deps.here(c.from.id, c.to.id),
      now,
      clock: ck,
      lang: uiLang(),
    });
    const fireAt = plan.result === "armed" ? plan.fireAt : null;
    // One timeout, at the instant the words change (never a ticking timer).
    if (fireAt !== null && fireAt > now && dlg.open)
      wake = window.setTimeout(update, Math.min(fireAt - now, 2_000_000_000));
    show(block, fireAt !== null);
    if (fireAt !== null) {
      setText($("r-fire-time"), fullTime(fireAt, board.timeZone, ck, uiLang()));
      // The engine's summary, word for word; no wrapped line starts with "·"
      // or with a lone "PM".
      setText($("r-summary"), keepTimes(keepDots(plan.text.summary ?? "")));
      // The rider's own minutes (a taxi) arm it; the explanation stays.
      if (cannot) said.push(h("p", {}, cannot));
    } else {
      setText($("r-fire-time"), "");
      setText($("r-summary"), "");
      // A sailing the board doesn't list has nothing for planReminder to
      // anchor to. Gone from the timetable, it gets the boats the alert notice
      // offers (reconcile's alternatives); on a date with no verified
      // timetable it may still run, and the sheet says that instead.
      const unlisted =
        plan.result === "unknownSailing"
          ? sheetUnlisted({ board, seen: c, now, plan: minutesNow(), lang: uiLang() })
          : null;
      // Past its leave time: the cannot line instead of `Time to leave now`.
      const words = plan.result === "tooLate" && cannot ? cannot : (unlisted?.message ?? plan.text.message ?? "");
      said.push(h("p", {}, words));
      const offered = unlisted?.alternatives ?? plan.alternatives;
      if (offered.length) {
        const ul = h("ul", { class: "alts" });
        for (const id of offered) {
          const alt = board.sailings.find((x) => x.id === id);
          if (!alt) continue;
          // The engine's label (`Use the 6:05 PM ferry`, `… tomorrow`): it opens that sailing here.
          const label = alternativeLabel(Date.parse(alt.scheduledDeparture), now, board.timeZone, ck, uiLang());
          const b = h("button", { type: "button", class: "textbtn", "data-alt": id }, label);
          ul.append(h("li", {}, b));
        }
        said.push(ul);
      }
    }
    const key = said
      .map((n) =>
        [n.textContent, ...[...n.querySelectorAll<HTMLElement>("[data-alt]")].map((b) => b.dataset.alt)].join("|"),
      )
      .join("\n");
    if (message.dataset.said !== key) {
      message.replaceChildren(...said);
      message.dataset.said = key;
    }
    const here = armedHere();
    // `Boat horn set for 4:55 PM` is about an alert that is set.
    if ((!here || plan.result !== "armed") && confirm.dataset.text?.endsWith("|true")) setConfirm("");
    // Disabling the focused button would drop the focus to <body> inside the
    // modal dialog: it moves to the first offered boat, else to Close.
    const focused = document.activeElement === armBtn;
    armBtn.disabled = plan.result !== "armed";
    if (focused && armBtn.disabled)
      (message.querySelector<HTMLElement>("[data-alt]") ?? dlg.querySelector<HTMLElement>("[data-close]"))?.focus();
    setText(armBtn, here ? ui("reminder.update") : ui("reminder.arm"));
    show(cancelBtn, here !== null);
  }

  async function arm() {
    // Unlock audio inside this click so the timer may play the horn later.
    const wanted = pickedSound();
    const primed = wanted === "horn" ? await primeAudio(deps.horn) : false;
    const sound = wanted === "horn" && primed ? "horn" : "quiet";
    const c = ctx;
    const r = compute(Date.now(), sound);
    const sailing = r?.board.sailings.find((x) => x.id === c?.sailingId);
    if (!c || !r || !sailing) {
      update();
      return;
    }
    const a = alertFromPlan({
      plan: r.plan,
      sailing,
      region: r.board.region,
      from: c.from,
      to: c.to,
      ...minutesNow(),
      sound,
    });
    if (!a) {
      update();
      return;
    }
    deps.arm(a);
    // Confirm only after the timer is actually armed.
    setConfirm(
      wanted === "quiet" || primed ? a.confirmation : ui("alert.noSound", { confirmation: a.confirmation }),
      true,
    );
    update();
  }

  armBtn.addEventListener("click", () => void arm());
  cancelBtn.addEventListener("click", () => {
    deps.cancel();
    setConfirm(ui("reminder.removed"));
    update();
  });
  for (const el of [access, margin, ...soundInputs()]) {
    el.addEventListener(el.type === "radio" ? "change" : "input", () => {
      setConfirm("");
      // Once the rider changes the minutes, they're theirs: no band caption under them.
      syncCaption();
      update();
    });
  }
  message.addEventListener("click", (e) => {
    const id = (e.target as HTMLElement).closest<HTMLElement>("[data-alt]")?.dataset.alt;
    if (id && ctx) open(ctx.from, ctx.to, id);
  });
  for (const b of dlg.querySelectorAll("[data-close]")) {
    b.addEventListener("click", () => {
      dlg.close();
    });
  }
  dlg.addEventListener("close", () => {
    clearTimeout(wake);
    ctx = null;
  });

  function open(from: TerminalRef, to: TerminalRef, sailingId: string) {
    const existing = deps.alert();
    const same = existing?.state === "armed" && existing.sailingId === sailingId ? existing : null;
    const mine = existing?.sailingId === sailingId ? existing : null;
    ctx = {
      from,
      to,
      sailingId,
      serviceDate: mine?.serviceDate ?? null,
      scheduled: mine ? Date.parse(mine.scheduledDeparture) : null,
    };
    const p = deps.plan(from.id, to.id);
    const now = Date.now();
    const board = deps.board(from, to, now);
    const sailing = board.sailings.find((x) => x.id === sailingId);
    // Today's default (the armed minutes when re-arming, else the plan's),
    // raised only by the main screen's hold for a boat within 90 minutes today.
    const start = sailing
      ? sheetAccessMinutes({
          board,
          sailing,
          plan: p,
          here: deps.here(from.id, to.id),
          armed: same ? { accessMinutes: same.accessMinutes } : null,
          now,
          clock: deps.clock(),
          lang: uiLang(),
        })
      : { minutes: same?.accessMinutes ?? p.accessMinutes, caption: [] };
    access.value = String(start.minutes);
    defaultMinutes = access.value;
    drawCaption(start.caption);
    margin.value = String(same?.marginMinutes ?? p.marginMinutes);
    const sound = same?.sound ?? "horn";
    for (const r of soundInputs()) r.checked = r.value === sound;
    setConfirm("");
    if (!dlg.open) dlg.showModal();
    update();
  }

  /**
   * The stored alert changed under an open sheet (reconcile re-keyed it,
   * moved it earlier or removed it, or it was delivered). A sheet on the
   * alert's sailing follows a renamed trip silently: a re-key alone changes
   * nothing the rider sees. On that alert's sailing, the outcome line
   * follows: the new confirmation after a move, nothing after a removal or
   * once it has sounded (the message area then shows the engine's words;
   * `Boat horn set for 5:00 PM` under `Time to leave now` would contradict
   * them). Elsewhere it only refreshes.
   */
  function alertChanged(a: ArmedAlert | null, confirmation: string | null, prev: ArmedAlert | null = null) {
    if (!dlg.open || !ctx) return;
    const renamed = prev !== null && a !== null && a.sailingId !== prev.sailingId;
    if (renamed && ctx.sailingId === prev.sailingId) ctx.sailingId = a.sailingId;
    const rekeyOnly = renamed && a.state === prev.state && a.fireAt === prev.fireAt;
    if (a?.sailingId === ctx.sailingId && !rekeyOnly)
      setConfirm(confirmation ?? "", confirmation !== null && a.state === "armed");
    update();
  }

  return { open, update, alertChanged, isOpen: () => dlg.open };
}
