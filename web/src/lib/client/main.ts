// The departure board. Offline-first: render from the localStorage cache at
// once, refresh from the API in the background, and recompute only at the
// instants the screen can change (one setTimeout chain, re-checked on
// visibilitychange/focus). No per-second ticking.

import { computeAnswer } from "../engine/answer";
import type { DayFile, RealtimeDoc } from "../engine/board";
import { chooseDirection, type DirectionChoice } from "../engine/direction";
import { planReminder } from "../engine/reminder";
import { absoluteDate, clockTime, fullTime, localDate } from "../engine/time";
import type { Answer, DepartureBoard, TerminalRef } from "../engine/types";
import { API_BASE, APP_VERSION, OPERATOR_FALLBACK, REGION } from "../config";
import {
  alertFromPlan,
  type ArmedAlert,
  checkAlert,
  loadAlert,
  notifyIfGranted,
  playHorn,
  primeAudio,
  saveAlert,
} from "./alert";
import { apiUrl, getJSON } from "./api";
import { boardFromCache, DataCache, DEFAULT_TIME_ZONE, wantedDates } from "./cache";
import type { Manifest, TerminalCatalog } from "./contract";
import { $, bellIcon, h, setText, show } from "./dom";
import {
  assumptions,
  caption,
  dateOptions,
  headlineParts,
  nextChange,
  realtimeLine,
  type RowVM,
  rowsFor,
  sailingName,
  splitDot,
  timetableNote,
  upcoming,
} from "./model";
import { loadPrefs, planFor, type Prefs, resolveClock, savePrefs, systemClock, toEngineCommute } from "./prefs";
import { createReminderSheet } from "./reminder-ui";
import {
  loadLastRoute,
  loadOverride,
  parseShareParams,
  resolveRetired,
  type Route,
  saveLastRoute,
  saveOverride,
  shareUrl,
} from "./route";
import { createSettings } from "./settings-ui";
import { clearAll, openStorage } from "./storage";
import { claimRouteEvent, routeBatch, sendTelemetry, telemetryAllowed } from "./telemetry";

interface Term extends TerminalRef {
  url: string | null;
  destinations: string[];
}
type View = { kind: "commute"; id: string } | { kind: "browse"; route: Route; viaLink: boolean } | { kind: "none" };
type Net = "loading" | "online" | "offline" | "error";

const FULL_SYNC_EVERY_MS = 5 * 60_000;
const MANIFEST_POLL_MS = 15 * 60_000;
const BASE_TITLE = document.title;

export function boot() {
  const kv = openStorage();
  const cache = new DataCache(kv);
  let prefs: Prefs = loadPrefs(kv);
  const sysClock = systemClock();
  const clock = () => resolveClock(prefs.clock, sysClock);
  const deviceTz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const tz = () => cache.manifest?.body.timeZone ?? DEFAULT_TIME_ZONE;
  const gpc = (navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl === true;

  const boardEl = $("board");
  const fromSel = $("from", HTMLSelectElement);
  const toSel = $("to", HTMLSelectElement);
  const flipBtn = $("flip", HTMLButtonElement);
  const horn = $("horn", HTMLAudioElement);

  // ---------- terminals ----------
  const buildTerms: Term[] = [...fromSel.options]
    .filter((o) => o.value)
    .map((o) => ({ id: o.value, name: o.text, shortName: o.dataset.short ?? o.text, url: null, destinations: [] }));
  let terms = new Map<string, Term>();
  let retired: TerminalCatalog["retired"] = [];
  function loadTerms() {
    const cat = cache.catalog?.body;
    const list: Term[] = cat?.terminals.length
      ? cat.terminals.map((t) => ({
          id: t.id,
          name: t.name,
          shortName: t.shortName,
          url: t.url ?? null,
          destinations: t.destinations ?? [],
        }))
      : buildTerms;
    terms = new Map(list.map((t) => [t.id, t]));
    retired = cat?.retired ?? [];
  }
  loadTerms();
  const resolveId = (id: string): string | null => {
    const r = resolveRetired(id, retired);
    return r && terms.has(r) ? r : null;
  };
  const ref = (id: string): TerminalRef => {
    const t = terms.get(id);
    if (!t) throw new Error(`unknown terminal ${id}`);
    return { id: t.id, name: t.name, shortName: t.shortName };
  };

  // ---------- which route ----------
  function initialView(): View {
    const link = parseShareParams(location.search, (id) => resolveId(id) !== null);
    const linkFrom = link && resolveId(link.from);
    const linkTo = link && resolveId(link.to);
    if (linkFrom && linkTo) return { kind: "browse", route: { from: linkFrom, to: linkTo }, viaLink: true };
    if (prefs.defaultCommuteId && prefs.commutes.some((c) => c.id === prefs.defaultCommuteId))
      return { kind: "commute", id: prefs.defaultCommuteId };
    const last = loadLastRoute(kv);
    return last ? { kind: "browse", route: last, viaLink: false } : { kind: "none" };
  }
  let view: View = initialView();

  function current(now: number): { route: Route | null; choice: DirectionChoice | null } {
    if (view.kind === "commute") {
      const id = view.id;
      const c = prefs.commutes.find((x) => x.id === id);
      const home = c && resolveId(c.home);
      const work = c && resolveId(c.work);
      if (c && home && work && home !== work) {
        const ov = loadOverride(kv);
        const choice = chooseDirection(
          toEngineCommute({ ...c, home, work }, tz()),
          now,
          ov?.commuteId === c.id ? { direction: ov.direction, setAt: ov.setAt } : null,
        );
        return { route: { from: choice.from, to: choice.to }, choice };
      }
      view = { kind: "none" };
    }
    if (view.kind === "browse") {
      const from = resolveId(view.route.from);
      const to = resolveId(view.route.to);
      if (from && to && from !== to) return { route: { from, to }, choice: null };
    }
    return { route: null, choice: null };
  }

  /**
   * Show a route. `persist` remembers it as the last route; a notification
   * tap shows the alert's sailing without persisting browsing mode, so the
   * next visit still opens on the commute.
   */
  function setRoute(route: Route, persist = true) {
    const viaLink = view.kind === "browse" && view.viaLink;
    view = { kind: "browse", route, viaLink };
    if (persist) saveLastRoute(kv, route);
    // Only a page opened from a share link keeps its URL in step; otherwise
    // the address bar stays "/" so a saved commute never leaks into a URL.
    if (viaLink) history.replaceState(null, "", shareUrl(location.origin, route));
  }

  // ---------- data ----------
  let net: Net = "loading";
  const missingDays = new Set<string>();
  const cacheView = () => ({
    manifest: cache.manifest?.body ?? null,
    versions: cache.versions(),
    getDay: (v: string, d: string) => cache.getDay(v, d),
    realtime: cache.realtime,
  });
  const hasData = () => cache.manifest !== null || cache.versions().size > 0;
  const boardFor = (from: TerminalRef, to: TerminalRef, now: number) =>
    boardFromCache(cacheView(), from, to, now, REGION);

  let syncing: Promise<void> | null = null;
  let lastFullSync = 0;

  async function syncRealtime(m: Manifest) {
    if (!m.realtime.supported) return;
    const prev = cache.realtime;
    const r = await getJSON<RealtimeDoc>(apiUrl(API_BASE, m.links.realtime), prev?.etag ?? null);
    if (r.kind === "ok") cache.setRealtime(r.body, r.etag, Date.now());
    else if (r.kind === "notModified" && prev) cache.setRealtime(prev.body, prev.etag, Date.now());
  }

  function sync(): Promise<void> {
    syncing ??= (async () => {
      const started = Date.now();
      try {
        const prev = cache.manifest;
        const m = await getJSON<Manifest>(apiUrl(API_BASE, `/v1/regions/${REGION}/manifest`), prev?.etag ?? null);
        if (m.kind === "ok") cache.setManifest(m.body, m.etag, started);
        else if (m.kind === "notModified" && prev) cache.touchManifest(started);
        else throw new Error(`manifest: ${m.kind}`);
        const fresh = cache.manifest;
        if (!fresh) throw new Error("manifest not stored");
        const manifest = fresh.body;
        const version = manifest.schedule.version;

        const cat = cache.catalog;
        if (cat?.body.scheduleVersion !== version || started - cat.savedAt > 86_400_000) {
          const r = await getJSON<TerminalCatalog>(apiUrl(API_BASE, manifest.links.terminals), cat?.etag ?? null);
          if (r.kind === "ok") cache.setCatalog(r.body, r.etag, started);
          else if (r.kind === "notModified" && cat) cache.setCatalog(cat.body, cat.etag, started);
          loadTerms();
        }

        const cov = manifest.schedule.coverage;
        const want = wantedDates(started, manifest.timeZone).filter(
          (d) =>
            (!cov || (d >= cov.start && d < cov.end)) &&
            !cache.hasDay(version, d) &&
            !missingDays.has(`${version}:${d}`),
        );
        const results = await Promise.allSettled(
          want.map(async (d) => {
            const r = await getJSON<DayFile>(apiUrl(API_BASE, manifest.links.day.replace("{date}", d)));
            if (r.kind === "ok") cache.putDay(version, d, r.body);
            else if (r.kind === "missing") missingDays.add(`${version}:${d}`);
            else throw new Error(`day ${d}: ${r.kind}`);
          }),
        );
        cache.prune(localDate(started, manifest.timeZone), version);
        await syncRealtime(manifest);
        lastFullSync = started;
        net = results.some((r) => r.status === "rejected") ? "error" : "online";
      } catch {
        net = navigator.onLine ? "error" : "offline";
      } finally {
        syncing = null;
        render();
        schedulePoll();
      }
    })();
    return syncing;
  }

  let pollTimer = 0;
  function schedulePoll() {
    clearTimeout(pollTimer);
    if (document.visibilityState !== "visible") return;
    const m = cache.manifest?.body;
    // Never poll realtime faster than the service polls upstream.
    const rtEvery = m?.realtime.supported ? Math.max(15, m.realtime.pollSeconds ?? 60) * 1000 : Infinity;
    pollTimer = window.setTimeout(() => void poll(), Math.min(rtEvery, MANIFEST_POLL_MS));
  }

  async function poll() {
    const man = cache.manifest?.body;
    if (Date.now() - lastFullSync >= FULL_SYNC_EVERY_MS || !man) {
      await sync();
      return;
    }
    try {
      await syncRealtime(man);
      net = "online";
    } catch {
      net = navigator.onLine ? "error" : "offline";
    }
    render();
    schedulePoll();
  }

  // ---------- alert ----------
  let alert: ArmedAlert | null = loadAlert(kv);
  if (alert && alert.state !== "armed" && Date.now() - (alert.handledAt ?? 0) > 3_600_000) {
    alert = null;
    saveAlert(kv, null);
  }
  const setAlert = (a: ArmedAlert | null) => {
    alert = a;
    saveAlert(kv, a);
  };
  // After a reload the arming click is gone; re-unlock audio on the next interaction.
  if (alert?.state === "armed") {
    const unlock = () => void primeAudio(horn);
    addEventListener("pointerdown", unlock, { once: true, capture: true });
    addEventListener("keydown", unlock, { once: true, capture: true });
  }

  function runAlert(now: number) {
    const armed = alert?.state === "armed" ? alert : null;
    if (armed) {
      const s = boardFor(armed.from, armed.to, now).sailings.find((x) => x.id === armed.sailingId);
      if (s && s.status !== "scheduled") {
        setAlert({ ...armed, state: "cancelled", handledAt: now });
        return;
      }
    }
    const c = checkAlert(alert, now);
    if (c === "fire" && alert) {
      const fired: ArmedAlert = { ...alert, state: "fired", handledAt: now };
      setAlert(fired);
      notifyIfGranted(fired, fired.title, fired.body, () => {
        showAlertSailing(fired);
      });
      void playHorn(horn).then((ok) => {
        if (alert?.key === fired.key) {
          setAlert({ ...alert, played: ok });
          drawBanner(Date.now());
        }
      });
    } else if (c === "late" && alert) {
      // Deadline passed while the page was hidden or closed: no obsolete horn.
      setAlert({ ...alert, state: "late", handledAt: now });
    }
  }

  /** A notification tap: bring the page forward on the alert's route and day, without persisting it. */
  function showAlertSailing(a: ArmedAlert) {
    window.focus();
    const now = Date.now();
    const shown = current(now).route;
    if (shown?.from !== a.from.id || shown.to !== a.to.id) setRoute({ from: a.from.id, to: a.to.id }, false);
    selectedDate = a.serviceDate;
    render();
  }

  /**
   * One tap on an alternative in the banner arms it with the same travel
   * time and margin, inside this click (which also unlocks the horn).
   */
  async function armAlternative(sailingId: string) {
    const prev = alert;
    if (!prev) return;
    const primed = await primeAudio(horn);
    const now = Date.now();
    const b = boardFor(prev.from, prev.to, now);
    const sound = primed ? "horn" : "quiet";
    const minutes = { accessMinutes: prev.accessMinutes, marginMinutes: prev.marginMinutes };
    const plan = planReminder({ board: b, sailingId, now, plan: minutes, sound, clock: clock() });
    const sailing = b.sailings.find((x) => x.id === sailingId);
    const next =
      sailing && alertFromPlan({ plan, sailing, region: b.region, from: prev.from, to: prev.to, ...minutes, sound });
    if (!next) {
      render(); // e.g. its leave time passed meanwhile: the banner offers what's left
      return;
    }
    setAlert(next);
    render();
    // Confirm only after the timer is armed, then keep focus near it.
    setText(
      $("live"),
      primed
        ? next.confirmation
        : `${next.confirmation}. This browser didn’t allow sound, so the alert will be visual only.`,
    );
    $("armed-line").focus();
  }

  function drawBanner(now: number) {
    const banner = $("alert-banner");
    const a = alert && alert.state !== "armed" ? alert : null;
    show(banner, !!a);
    document.title = a && a.state !== "cancelled" ? `Leave now · ${BASE_TITLE}` : BASE_TITLE;
    if (!a) return;
    const b = boardFor(a.from, a.to, now);
    const ck = clock();
    const plan = planReminder({ board: b, sailingId: a.sailingId, now, plan: a, sound: a.sound, clock: ck });
    const alts = $("alert-alts");
    alts.replaceChildren();
    if (a.state === "fired") {
      setText($("alert-title"), a.title);
      setText($("alert-body"), a.body);
      show($("alert-sound"), a.played === false);
      setText($("alert-sound"), "The browser blocked the horn, so this alert is silent.");
      return;
    }
    show($("alert-sound"), false);
    if (a.state === "late") {
      setText($("alert-title"), plan.text.message ?? "Time to leave now");
      setText(
        $("alert-body"),
        `This page was in the background or closed when your alert for the ${fullTime(Date.parse(a.scheduledDeparture), b.timeZone, ck)} ferry was due at ${fullTime(a.fireAt, b.timeZone, ck)}, so no horn played.`,
      );
    } else {
      setText($("alert-title"), plan.text.message ?? "Your ferry was cancelled");
      setText(
        $("alert-body"),
        plan.alternatives.length
          ? "Pick another sailing for a new alert with the same travel time. Nothing is re-armed automatically."
          : "There’s no later sailing to offer. Nothing is re-armed automatically.",
      );
    }
    for (const id of plan.alternatives) {
      const s = b.sailings.find((x) => x.id === id);
      if (!s) continue;
      const btn = h(
        "button",
        { type: "button", class: "textbtn", "data-alt": id },
        `Remind me for ${sailingName(Date.parse(s.scheduledDeparture), now, b.timeZone, ck)}`,
      );
      alts.append(h("li", {}, btn));
    }
  }

  // ---------- rendering ----------
  let lastPrimary: string | null | undefined;
  let lastHeadline = "";
  let renderTimer = 0;
  let selectedDate: string | null = null;
  const sentThisSession = new Set<string>();

  function syncPickers(route: Route | null) {
    const order = [...terms.values()];
    fillSelect(fromSel, order, route?.from ?? fromSel.value);
    const from = terms.get(route?.from ?? fromSel.value);
    const dests = from?.destinations.length
      ? order.filter((t) => from.destinations.includes(t.id) || t.id === route?.to)
      : order.filter((t) => t.id !== from?.id);
    fillSelect(toSel, dests, route?.to ?? toSel.value);
    for (const [sel, nameId] of [
      [fromSel, "from-name"],
      [toSel, "to-name"],
    ] as const) {
      const t = terms.get(sel.value);
      const el = $(nameId);
      el.classList.toggle("placeholder", !t);
      setText($(`${nameId}-text`), t ? t.name : "Choose a terminal");
    }
    flipBtn.disabled = !route;
  }

  function fillSelect(sel: HTMLSelectElement, list: Term[], value: string) {
    const ids = list.map((t) => t.id).join("|");
    if (sel.dataset.ids !== ids) {
      const placeholder = h("option", { value: "", disabled: true }, "Choose a terminal");
      sel.replaceChildren(
        placeholder,
        ...list.map((t) => h("option", { value: t.id, "data-short": t.shortName }, t.name)),
      );
      sel.dataset.ids = ids;
    }
    sel.value = list.some((t) => t.id === value) ? value : "";
  }

  function drawAnswer(answer: Answer, board: DepartureBoard, extraNotes: string[]) {
    const hl = $("headline");
    if (lastHeadline !== answer.text.headline || hl.querySelector(".sk")) {
      hl.replaceChildren(
        ...headlineParts(answer.text.headline).map((p) => (p.unit ? h("span", { class: "unit" }, p.text) : p.text)),
      );
      lastHeadline = answer.text.headline;
    }
    const detail = $("detail");
    if (detail.dataset.text !== answer.text.detail) {
      const parts = splitDot(answer.text.detail);
      detail.replaceChildren(
        ...parts.flatMap((p, i) => (i === 0 ? [p] : [" ", h("span", { class: "dot" }, "·"), " ", p])),
      );
      detail.dataset.text = answer.text.detail;
    }
    setText($("next"), answer.text.next ?? "");

    const notes = [...answer.text.notes.map((t) => ({ t, c: "" })), ...extraNotes.map((t) => ({ t, c: "notice" }))];
    if (answer.text.zoneNote) notes.push({ t: answer.text.zoneNote, c: "zone" });
    for (const a of board.alerts) notes.push({ t: a.header, c: "notice" });
    const ul = $("notes");
    const key = notes.map((n) => n.t).join("\n");
    if (ul.dataset.text !== key) {
      ul.replaceChildren(...notes.map((n) => h("li", { class: n.c || null }, n.t)));
      ul.dataset.text = key;
    }

    // Reminder entry point and the armed line.
    const remind = $("remind-answer", HTMLButtonElement);
    const primaryId =
      answer.state === "leave" || answer.state === "leaveNow" ? (answer.primary?.sailingId ?? null) : null;
    const canRemind = primaryId !== null;
    show(remind, canRemind);
    if (canRemind) {
      remind.dataset.sailing = primaryId;
      const armed = alert?.state === "armed" && alert.sailingId === primaryId;
      const label = armed ? "Edit leave alert" : "Remind me to leave";
      if (remind.dataset.label !== label) {
        remind.replaceChildren(bellIcon(armed), label);
        remind.dataset.label = label;
      }
    }
    const armedLine = $("armed-line");
    show(armedLine, alert?.state === "armed");
    if (alert?.state === "armed") {
      const t = (ms: number) => fullTime(ms, board.timeZone, clock());
      // The answer's own button already edits an alert on the answer's sailing.
      const onAnswer = canRemind && alert.sailingId === primaryId;
      const sameRoute = alert.from.id === board.from.id && alert.to.id === board.to.id;
      const where = sameRoute ? "" : ` from ${alert.from.shortName} to ${alert.to.shortName}`;
      const sailing = sailingName(
        Date.parse(alert.scheduledDeparture),
        Date.parse(board.generatedAt),
        board.timeZone,
        clock(),
      );
      const text = `Alert at ${t(alert.fireAt)} for ${sailing}${where}, while this page is open.`;
      const key = `${text}|${onAnswer}`;
      if (armedLine.dataset.text !== key) {
        const edit = onAnswer
          ? null
          : h(
              "button",
              { type: "button", class: "textbtn inline", "data-edit-alert": true, "aria-haspopup": "dialog" },
              "Edit alert",
            );
        armedLine.replaceChildren(h("span", {}, text), edit ? " " : "", edit ?? "");
        armedLine.dataset.text = key;
      }
    }

    // One 200 ms fade when the answer moves to a different sailing.
    const id = answer.primary?.sailingId ?? null;
    if (lastPrimary !== undefined && id !== lastPrimary) {
      const box = $("answer");
      box.classList.remove("fade");
      box.getBoundingClientRect(); // restart the animation
      box.classList.add("fade");
      setText($("live"), [answer.text.headline, answer.text.detail].join(". "));
    }
    lastPrimary = id;
  }

  function rowEl(r: RowVM, opts: { timetable: boolean; selectedDate?: string }): HTMLTableRowElement {
    const armed = alert?.state === "armed" && alert.sailingId === r.sailingId;
    const cls = [r.isAnswer && "sel", r.kind !== "catchable" && "off", r.kind === "departed" && "gone"]
      .filter(Boolean)
      .join(" ");
    const day = opts.timetable ? (r.depDate !== opts.selectedDate ? r.day : null) : r.day;
    const sub = opts.timetable && r.arr ? `arrives ${r.arr}` : null;
    const tdT = h(
      "td",
      { class: "t" },
      r.dep,
      day ? h("span", { class: "sub" }, day) : null,
      sub ? h("span", { class: "sub" }, sub) : null,
    );
    const tdL = h("td", { class: "l" }, r.label, r.estimate ? h("span", { class: "sub" }, r.estimate) : null);
    const tdB = h("td", { class: "b" });
    if (r.canRemind || armed) {
      const label = armed
        ? `Leave alert set for the ${r.dep} ferry. Edit or cancel`
        : `Remind me to leave for the ${r.dep} ferry`;
      const btn = h(
        "button",
        {
          type: "button",
          class: "icon-btn bell-btn",
          "data-sailing": r.sailingId,
          "data-armed": armed,
          "aria-label": label,
          "aria-haspopup": "dialog",
        },
        bellIcon(armed),
      );
      tdB.append(btn);
    }
    return h("tr", { class: cls || null, "data-sailing-row": r.sailingId }, tdT, tdL, tdB);
  }

  function replaceRows(tbody: HTMLElement, rows: HTMLTableRowElement[]) {
    // Keep focus on the same bell if the user is tabbing through rows.
    const active = document.activeElement;
    const focused = active instanceof HTMLElement && tbody.contains(active) ? active.dataset.sailing : undefined;
    tbody.replaceChildren(...rows);
    if (focused && !tbody.contains(document.activeElement))
      tbody.querySelector<HTMLElement>(`[data-sailing="${CSS.escape(focused)}"]`)?.focus();
  }

  function drawFoot(board: DepartureBoard, route: Route, plan: ReturnType<typeof planFor>, now: number) {
    const m = cache.manifest?.body ?? null;
    const operators = m?.operators.length ? m.operators : null;
    const opName = operators?.[0]?.name ?? null;
    setText(
      $("assume"),
      assumptions({
        direction: plan.direction,
        mode: plan.mode,
        plan: plan.plan,
        operator: opName,
        parkingMinutes: plan.parkingMinutes,
      }),
    );
    const syn = $("synthetic");
    show(syn, board.schedule.synthetic);
    setText(syn, "Demo data: this timetable is synthetic, not real. Don’t use it to travel.");

    const src = $("source");
    const parts: (Node | string)[] = [];
    const fallbackOp = {
      id: "",
      name: OPERATOR_FALLBACK.name,
      url: OPERATOR_FALLBACK.url,
      attribution: `Schedule data: ${OPERATOR_FALLBACK.name}`,
      license: null,
    };
    for (const op of operators ?? [fallbackOp]) {
      parts.push(op.attribution.replace(/\.\s*$/, ""));
      if (op.license)
        parts.push(" (", h("a", { href: op.license.url, rel: "license noreferrer" }, op.license.name), ")");
      parts.push(". Official schedules: ", h("a", { href: op.url, rel: "noreferrer" }, op.name));
    }
    for (const id of [route.from, route.to]) {
      const t = terms.get(id);
      if (t?.url) parts.push(" · ", h("a", { href: t.url, rel: "noreferrer" }, t.shortName));
    }
    parts.push(". Always check the operator for service notices.");
    const srcKey = parts.map((p) => (typeof p === "string" ? p : (p as HTMLElement).outerHTML)).join("");
    if (src.dataset.text !== srcKey) {
      src.replaceChildren(...parts);
      src.dataset.text = srcKey;
    }
    setText($("realtime"), realtimeLine(board, m?.realtime.supported ?? false, clock()));
    setText($("net"), netLine(board, now));
  }

  function netLine(board: DepartureBoard, now: number): string {
    const m = cache.manifest;
    const ck = clock();
    const when = (ms: number) =>
      localDate(ms, board.timeZone) === localDate(now, board.timeZone)
        ? clockTime(ms, board.timeZone, ck)
        : absoluteDate(localDate(ms, board.timeZone));
    const version = board.schedule.version !== "none" ? `Timetable ${board.schedule.version}` : null;
    if (net === "loading") return [version, "checking for updates…"].filter(Boolean).join(" · ");
    if (net === "online") return [version, m ? `checked ${when(m.savedAt)}` : null].filter(Boolean).join(" · ");
    if (!hasData())
      return net === "offline"
        ? "You’re offline and no timetable is saved in this browser yet."
        : "Can’t reach the WhenBoat timetable service right now.";
    const head = net === "offline" ? "Offline" : "Can’t reach WhenBoat";
    return `${head}. Using the timetable saved ${m ? when(m.savedAt) : "earlier"}${version ? ` (${version})` : ""}.`;
  }

  function drawTimetable(board: DepartureBoard, rows: RowVM[], now: number) {
    const opts = dateOptions(board, now);
    const sel = $("tt-date", HTMLSelectElement);
    if (!selectedDate || !opts.some((o) => o.date === selectedDate)) selectedDate = opts[0]?.date ?? null;
    const optKey = opts.map((o) => `${o.date}:${o.status}`).join("|");
    if (sel.dataset.key !== optKey) {
      sel.replaceChildren(
        ...opts.map((o) =>
          h(
            "option",
            { value: o.date },
            o.label + (o.status === "noService" ? " · no boats" : o.status === "service" ? "" : " · not verified"),
          ),
        ),
      );
      sel.dataset.key = optKey;
    }
    if (selectedDate) sel.value = selectedDate;
    const day = rows.filter((r) => r.serviceDate === selectedDate);
    const status = board.dates.find((d) => d.date === selectedDate)?.status;
    const label = opts.find((o) => o.date === selectedDate)?.label ?? "";
    setText($("tt-caption"), `Sailings from ${board.from.name} to ${board.to.name}, ${label}`);
    const date = selectedDate ?? "";
    replaceRows(
      $("tt-body"),
      day.map((r) => rowEl(r, { timetable: true, selectedDate: date })),
    );
    setText($("tt-note"), timetableNote(status, day.length) ?? "");
  }

  function drawNoRoute() {
    boardEl.dataset.state = "empty";
    $("headline").replaceChildren("Choose your route");
    lastHeadline = "";
    setText($("detail"), "Pick where you’re leaving from and where you’re going.");
    $("detail").dataset.text = "";
    setText($("next"), "");
    $("notes").replaceChildren();
    $("notes").dataset.text = "";
    show($("remind-answer"), false);
    show($("armed-line"), false);
    $("rows-body").replaceChildren();
    $("tt-body").replaceChildren();
    setText($("tt-note"), "");
    setText($("assume"), "");
    $("share", HTMLButtonElement).disabled = true;
  }

  function render() {
    const now = Date.now();
    clearTimeout(renderTimer);
    boardEl.dataset.net = net;
    const { route, choice } = current(now);
    syncPickers(route);
    const ck = clock();
    setText($("caption-text"), route ? caption(view.kind === "commute" ? choice : null, tz(), ck) : "");
    const defaultId = prefs.defaultCommuteId;
    show(
      $("back-to-commute"),
      view.kind !== "commute" && !!defaultId && prefs.commutes.some((c) => c.id === defaultId),
    );

    runAlert(now);
    drawBanner(now);
    const targets: (number | null | undefined)[] = [
      alert?.state === "armed" ? alert.fireAt : null,
      choice?.nextAutoChange,
      choice?.overrideExpiresAt,
    ];

    if (!route) {
      drawNoRoute();
      schedule(now, targets);
      return;
    }
    $("share", HTMLButtonElement).disabled = false;
    if (!hasData() && net === "loading") {
      boardEl.dataset.state = "loading";
      schedule(now, targets);
      return;
    }
    boardEl.dataset.state = "ready";

    const from = ref(route.from);
    const to = ref(route.to);
    const board = boardFor(from, to, now);
    const pc = planFor(prefs, route.from, route.to);
    const answer = computeAnswer({ board, now, plan: pc.plan, deviceTimeZone: deviceTz, clock: ck });
    const rows = rowsFor(board, now, pc.plan, ck, answer);

    const extra: string[] = [];
    const fromT = terms.get(route.from);
    if (fromT?.destinations.length && !fromT.destinations.includes(route.to))
      extra.push(`No direct ferry from ${from.shortName} to ${to.shortName} in the current timetable.`);
    drawAnswer(answer, board, extra);
    replaceRows(
      $("rows-body"),
      upcoming(rows, answer).map((r) => rowEl(r, { timetable: false })),
    );
    drawTimetable(board, rows, now);
    drawFoot(board, route, pc, now);
    maybeTelemetry(route, board.timeZone, now);
    targets.push(nextChange(answer, rows, now, board.timeZone));
    schedule(now, targets);
  }

  function schedule(now: number, targets: (number | null | undefined)[]) {
    clearTimeout(renderTimer);
    const next = Math.min(...targets.filter((t): t is number => typeof t === "number" && t > now));
    if (Number.isFinite(next)) renderTimer = window.setTimeout(render, Math.min(next - now, 2_000_000_000));
  }

  function maybeTelemetry(route: Route, timeZone: string, now: number) {
    if (net === "loading" || !cache.manifest || !telemetryAllowed(prefs.telemetry, gpc)) return;
    const date = localDate(now, timeZone);
    const key = `${date}|${route.from}|${route.to}`;
    if (sentThisSession.has(key)) return;
    sentThisSession.add(key);
    if (!claimRouteEvent(kv, date, route.from, route.to)) return;
    sendTelemetry(
      apiUrl(API_BASE, "/v1/telemetry"),
      routeBatch(REGION, route.from, route.to, view.kind === "commute" ? "commute" : "browse", APP_VERSION),
    );
  }

  // ---------- dialogs ----------
  const sheet = createReminderSheet({
    board: boardFor,
    plan: (f, t) => planFor(prefs, f, t).plan,
    clock,
    alert: () => alert,
    arm: (a) => {
      setAlert(a);
      render();
    },
    cancel: () => {
      setAlert(null);
      render();
    },
    horn,
  });

  const settings = createSettings({
    prefs: () => prefs,
    save: (p) => {
      const hadDefault = prefs.defaultCommuteId;
      prefs = p;
      savePrefs(kv, p);
      if (
        p.defaultCommuteId &&
        (view.kind !== "browse" || !view.viaLink) &&
        (view.kind !== "commute" || hadDefault !== p.defaultCommuteId)
      ) {
        view = { kind: "commute", id: p.defaultCommuteId };
      }
      render();
    },
    reset: () => {
      clearAll(kv);
      location.replace(location.pathname);
    },
    terminals: () => [...terms.values()],
    suggest: () => {
      const r = current(Date.now()).route;
      if (!r) return null;
      // Evening views run work → home; morning views home → work.
      const evening = Number(clockTime(Date.now(), tz(), "h24").slice(0, 2)) >= 12;
      return evening ? { home: r.to, work: r.from } : { home: r.from, work: r.to };
    },
    systemClock: sysClock,
    gpc,
  });

  // ---------- events ----------
  function onPick(which: "from" | "to") {
    const { route } = current(Date.now());
    let from = fromSel.value;
    let to = toSel.value;
    if (route && from === to) {
      if (which === "from") to = route.from;
      else from = route.to;
    }
    if (from && to && from !== to) setRoute({ from, to });
    else if (view.kind === "commute") view = { kind: "none" };
    render();
  }
  fromSel.addEventListener("change", () => {
    onPick("from");
  });
  toSel.addEventListener("change", () => {
    onPick("to");
  });

  flipBtn.addEventListener("click", () => {
    const now = Date.now();
    const { route, choice } = current(now);
    if (view.kind === "commute" && choice) {
      saveOverride(kv, {
        commuteId: view.id,
        direction: choice.direction === "morning" ? "evening" : "morning",
        setAt: now,
      });
    } else if (route) setRoute({ from: route.to, to: route.from });
    render();
  });

  $("back-to-commute").addEventListener("click", () => {
    if (prefs.defaultCommuteId) view = { kind: "commute", id: prefs.defaultCommuteId };
    render();
  });

  const openSheetFor = (sailingId: string, from?: TerminalRef, to?: TerminalRef) => {
    const r = current(Date.now()).route;
    const f = from ?? (r ? ref(r.from) : null);
    const t = to ?? (r ? ref(r.to) : null);
    if (f && t) sheet.open(f, t, sailingId);
  };
  $("remind-answer").addEventListener("click", (e) => {
    const id = (e.currentTarget as HTMLElement).dataset.sailing;
    if (id) openSheetFor(id);
  });
  for (const id of ["rows", "tt"]) {
    $(id).addEventListener("click", (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLElement>("[data-sailing]");
      if (!btn?.dataset.sailing) return;
      // The armed bell always edits the armed alert, whatever route is shown.
      if (alert?.state === "armed" && alert.sailingId === btn.dataset.sailing)
        openSheetFor(alert.sailingId, alert.from, alert.to);
      else openSheetFor(btn.dataset.sailing);
    });
  }
  $("armed-line").addEventListener("click", (e) => {
    if (alert && (e.target as HTMLElement).closest("[data-edit-alert]"))
      openSheetFor(alert.sailingId, alert.from, alert.to);
  });
  $("alert-alts").addEventListener("click", (e) => {
    const id = (e.target as HTMLElement).closest<HTMLElement>("[data-alt]")?.dataset.alt;
    if (id && alert) void armAlternative(id);
  });
  $("alert-dismiss").addEventListener("click", () => {
    setAlert(null);
    render();
  });

  $("tt-date").addEventListener("change", (e) => {
    selectedDate = (e.target as HTMLSelectElement).value;
    render();
  });

  $("open-settings").addEventListener("click", () => {
    settings.open();
  });

  async function share() {
    const r = current(Date.now()).route;
    if (!r) return;
    const url = shareUrl(location.origin, r);
    const status = $("share-status");
    try {
      await navigator.clipboard.writeText(url);
      setText(status, "Link copied.");
    } catch {
      setText(status, url);
    }
  }
  $("share").addEventListener("click", () => {
    void share();
  });

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") {
      render(); // also catches an alert deadline that passed while hidden
      if (Date.now() - lastFullSync >= FULL_SYNC_EVERY_MS) void sync();
      else schedulePoll();
    } else clearTimeout(pollTimer);
  });
  addEventListener("focus", () => {
    render();
  });
  addEventListener("pageshow", (e) => e.persisted && (render(), void sync()));
  addEventListener("online", () => void sync());
  addEventListener("offline", () => {
    net = "offline";
    render();
  });
  addEventListener("storage", (e) => {
    if (e.key === "wb:prefs") prefs = loadPrefs(kv);
    else if (e.key === "wb:alert") alert = loadAlert(kv);
    else return;
    render();
  });

  render();
  void sync();
}
