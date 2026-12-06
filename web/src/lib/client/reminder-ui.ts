// The "Remind me to leave" sheet. Every figure it shows comes from the
// engine's planReminder(); arming requires a click, which also unlocks audio.

import { type ReminderPlan, planReminder } from "../engine/reminder";
import { dayLabel, fullTime, localDate } from "../engine/time";
import type { Clock, DepartureBoard, TerminalRef } from "../engine/types";
import { type ArmedAlert, alertFromPlan, primeAudio } from "./alert";
import { $, h, setText, show } from "./dom";
import { sailingName } from "./model";
import { LIMITS } from "./prefs";

export interface SheetDeps {
  board(from: TerminalRef, to: TerminalRef, now: number): DepartureBoard;
  plan(from: string, to: string): { accessMinutes: number; marginMinutes: number };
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
  let ctx: { from: TerminalRef; to: TerminalRef; sailingId: string } | null = null;

  const minutes = (el: HTMLInputElement, hi: number) => Math.min(hi, Math.max(0, Math.round(Number(el.value) || 0)));

  function compute(
    now: number,
    sound: "horn" | "quiet" = "horn",
  ): { board: DepartureBoard; plan: ReminderPlan } | null {
    if (!ctx) return null;
    const board = deps.board(ctx.from, ctx.to, now);
    const plan = planReminder({
      board,
      sailingId: ctx.sailingId,
      now,
      plan: { accessMinutes: minutes(access, LIMITS.total[1]), marginMinutes: minutes(margin, LIMITS.margin[1]) },
      sound,
      clock: deps.clock(),
    });
    return { board, plan };
  }

  function armedHere(): ArmedAlert | null {
    const a = deps.alert();
    return a?.state === "armed" && a.sailingId === ctx?.sailingId ? a : null;
  }

  function update() {
    const now = Date.now();
    const r = compute(now);
    const c = ctx;
    if (!r || !c) return;
    const { board, plan } = r;
    const ck = deps.clock();
    const s = board.sailings.find((x) => x.id === c.sailingId);
    setText($("r-from"), c.from.name);
    setText($("r-to"), c.to.name);
    if (s) {
      const dep = Date.parse(s.scheduledDeparture);
      const day = dayLabel(localDate(dep, board.timeZone), localDate(now, board.timeZone));
      setText($("r-sailing"), `${fullTime(dep, board.timeZone, ck)} ferry · ${day}`);
    } else setText($("r-sailing"), "—");

    message.replaceChildren();
    if (plan.result === "armed" && plan.fireAt !== null) {
      setText($("r-fire"), `Alert at ${fullTime(plan.fireAt, board.timeZone, ck)}`);
      setText($("r-summary"), plan.text.summary ?? "");
    } else {
      setText($("r-fire"), "");
      setText($("r-summary"), "");
      message.append(h("p", {}, plan.text.message ?? ""));
      if (plan.alternatives.length) {
        const ul = h("ul", { class: "alts" });
        for (const id of plan.alternatives) {
          const alt = board.sailings.find((x) => x.id === id);
          if (!alt) continue;
          const label = `Remind me for ${sailingName(Date.parse(alt.scheduledDeparture), now, board.timeZone, ck)} instead`;
          const b = h("button", { type: "button", class: "textbtn", "data-alt": id }, label);
          ul.append(h("li", {}, b));
        }
        message.append(ul);
      }
    }
    const here = armedHere();
    armBtn.disabled = plan.result !== "armed";
    setText(armBtn, here ? "Update alert" : "Set alert");
    show(cancelBtn, here !== null);
  }

  async function arm() {
    // Unlock audio inside this click so the timer may play the horn later.
    const primed = await primeAudio(deps.horn);
    const c = ctx;
    const r = compute(Date.now(), primed ? "horn" : "quiet");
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
      accessMinutes: minutes(access, LIMITS.total[1]),
      marginMinutes: minutes(margin, LIMITS.margin[1]),
      sound: primed ? "horn" : "quiet",
    });
    if (!a) {
      update();
      return;
    }
    deps.arm(a);
    // Confirm only after the timer is actually armed.
    setText(
      confirm,
      primed ? a.confirmation : `${a.confirmation}. This browser didn’t allow sound, so the alert will be visual only.`,
    );
    update();
  }

  armBtn.addEventListener("click", () => void arm());
  cancelBtn.addEventListener("click", () => {
    deps.cancel();
    setText(confirm, "Alert cancelled.");
    update();
  });
  for (const el of [access, margin]) {
    el.addEventListener("input", () => {
      setText(confirm, "");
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
  dlg.addEventListener("close", () => (ctx = null));

  function open(from: TerminalRef, to: TerminalRef, sailingId: string) {
    ctx = { from, to, sailingId };
    const existing = deps.alert();
    const same = existing?.state === "armed" && existing.sailingId === sailingId ? existing : null;
    const p = deps.plan(from.id, to.id);
    access.value = String(same?.accessMinutes ?? p.accessMinutes);
    margin.value = String(same?.marginMinutes ?? p.marginMinutes);
    setText(confirm, "");
    update();
    if (!dlg.open) dlg.showModal();
  }

  return { open, update, isOpen: () => dlg.open };
}
