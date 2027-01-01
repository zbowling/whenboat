// The terminal picker (docs/flows/terminal-picker.md): a sheet with a map of
// the ferry terminals and the list of their names. A tap on a name picks it; a
// tap on a dot says what it is, with a button that picks it.

import { tr } from "../engine/i18n";
import { type PickerArea, pickerGoes, pickerOpening, pickerSections } from "../engine/picker";
import type { TravelTable } from "../engine/travel";
import { $, h, one, setText, show } from "./dom";
import { ui, uiLang } from "./i18n";
import type { TerminalMap } from "./terminal-map";

export interface PickerTerminal {
  id: string;
  name: string;
  shortName: string;
  destinations: readonly string[];
}

export interface TerminalSheetView {
  /** Every terminal, by name. */
  terminals: readonly PickerTerminal[];
  from: string | null;
  to: string | null;
  /** What TO can be: every other terminal while the timetable doesn't say. */
  destinations: readonly string[];
  /** The timetable says where the ferries go from FROM. */
  known: boolean;
  /** The engine's `nearYou`, quickest first. */
  near: readonly string[];
  /** The located terminal. */
  closest: string | null;
  /** The browser has location at all. */
  supported: boolean;
  granted: boolean;
  /** No pick is live. */
  automatic: boolean;
  /** Where the rider is, for their dot: drawn on this page and nowhere else. */
  you: { lat: number; lon: number } | null;
}

export type Stop = "from" | "to";

export function createTerminalSheet(deps: {
  apiBase: string;
  view(): TerminalSheetView;
  table(): Promise<TravelTable | null>;
  /** `null` is `Closest to me`. Inside the tap: the browser may ask only now. */
  pick(stop: Stop, id: string | null): void;
}) {
  const dlg = $("terminal-sheet", HTMLDialogElement);
  const list = $("terminal-list");
  const card = $("terminal-card");
  const side = $("terminal-side");
  const wide = $("terminal-view", HTMLButtonElement);
  const off = $("terminal-off");
  const t = (key: string, params: Record<string, string> = {}) => tr(uiLang(), key, params);

  let stop: Stop = "from";
  /** The terminals on the card. */
  let tapped: readonly string[] = [];
  let map: TerminalMap | null = null;
  let points = new Map<string, { lat: number; lon: number }>();
  /** Counts the openings: what loads for one that closed is dropped. */
  let opening = 0;
  let shows: "near" | "all" | "trip" | "closer" = "all";

  const pane = $("terminal-map");
  const room = new ResizeObserver(() => {
    if (!dlg.open || !pane.clientHeight) return;
    room.disconnect();
    void openMap();
  });

  const current = (v: TerminalSheetView) => (stop === "from" ? v.from : v.to);
  const byId = (v: TerminalSheetView, id: string) => v.terminals.find((x) => x.id === id);
  const shorts = (v: TerminalSheetView, ids: readonly string[]) =>
    v.terminals.filter((x) => ids.includes(x.id)).map((x) => x.shortName);
  const goes = (v: TerminalSheetView, x: PickerTerminal) => pickerGoes(uiLang(), shorts(v, x.destinations));
  const close = (v: TerminalSheetView) => (v.near.length ? v.near : v.closest ? [v.closest] : []);

  const reached = (v: TerminalSheetView, id: string) => stop === "from" || v.destinations.includes(id);

  function row(v: TerminalSheetView, id: string, sub: string) {
    const x = byId(v, id);
    const on = id === current(v) && !(stop === "from" && v.automatic && v.granted);
    return h(
      "button",
      { type: "button", class: "terminal-row", "data-terminal": id, "aria-pressed": String(on) },
      h(
        "span",
        {},
        h("span", { class: "terminal-name" }, x?.name ?? id),
        sub ? h("span", { class: "terminal-sub" }, sub) : null,
      ),
    );
  }

  const heading = (area: PickerArea) => (area === "near" ? ui("board.nearYou") : t(`picker.area.${area}`));

  function drawList(v: TerminalSheetView) {
    const key = JSON.stringify([
      uiLang(),
      stop,
      v.terminals,
      v.from,
      v.to,
      v.destinations,
      v.known,
      v.near,
      v.closest,
      v.granted,
      v.automatic,
    ]);
    if (list.dataset.key === key) return;
    list.dataset.key = key;
    const had = list.contains(document.activeElement)
      ? (document.activeElement as HTMLElement).dataset.terminal
      : undefined;
    const ids = v.terminals.map((x) => x.id);
    if (stop === "from") {
      const closest = v.closest ? byId(v, v.closest)?.name : null;
      const sub = !v.granted ? t("picker.seeYou") : (closest ?? ui("board.notFoundYet"));
      list.replaceChildren(
        ...(v.supported
          ? [
              h(
                "button",
                {
                  type: "button",
                  class: "terminal-row",
                  "data-terminal": "",
                  "aria-pressed": String(v.automatic && v.granted),
                },
                h(
                  "span",
                  {},
                  h("span", { class: "terminal-name" }, ui("board.closest")),
                  h("span", { class: "terminal-sub" }, sub),
                ),
              ),
            ]
          : []),
        ...pickerSections(ids, v.near).flatMap((s) => [
          h("h3", { class: "group-h" }, heading(s.area)),
          ...s.ids.map((id) => {
            const x = byId(v, id);
            return row(v, id, x ? goes(v, x) : "");
          }),
        ]),
      );
    } else
      list.replaceChildren(
        // While the timetable doesn't say, these are every terminal, not where its ferries go.
        ...(v.known
          ? [h("h3", { class: "group-h" }, t("picker.fromHere", { name: shorts(v, v.from ? [v.from] : []).join("") }))]
          : []),
        ...pickerSections(
          ids.filter((id) => v.destinations.includes(id)),
          [],
        ).flatMap((s) => s.ids.map((id) => row(v, id, ""))),
      );
    if (had !== undefined) list.querySelector<HTMLElement>(`[data-terminal="${had}"]`)?.focus();
  }

  const drawTitle = () => {
    setText($("terminal-title"), t(stop === "from" ? "picker.from" : "picker.to"));
  };

  /** The terminals at a tapped dot, each with its button. Not for the one already picked. */
  function drawCard(v: TerminalSheetView) {
    const ids = tapped;
    const key = JSON.stringify([uiLang(), stop, ids, current(v), v.from, v.destinations, v.terminals]);
    if (card.dataset.key === key) return;
    card.dataset.key = key;
    const some = ids.length > 1 || (ids.length === 1 && ids[0] !== current(v));
    const held = card.contains(document.activeElement)
      ? ((document.activeElement as HTMLElement).dataset.terminal ?? "")
      : null;
    show(card, some);
    if (!some) {
      card.replaceChildren();
      if (held !== null) list.querySelector<HTMLElement>('[aria-pressed="true"]')?.focus({ preventScroll: true });
      return;
    }
    const from = v.from ? (byId(v, v.from)?.shortName ?? "") : "";
    card.replaceChildren(
      ...ids.flatMap((id) => {
        const x = byId(v, id);
        if (!x) return [];
        const open = reached(v, id);
        const sub = stop === "from" ? goes(v, x) : open || id === v.from ? "" : t("picker.noFerry", { name: from });
        return [
          h("h3", { tabindex: "-1" }, x.name),
          sub ? h("p", { class: "terminal-sub" }, sub) : null,
          open
            ? h(
                "button",
                { type: "button", class: "btn-primary", "data-terminal": id },
                t(stop === "from" ? "picker.leaveHere" : "picker.goHere"),
              )
            : null,
        ].filter((n) => n !== null);
      }),
    );
    // The timetable or the location changed under a focused button.
    if (held !== null)
      (card.querySelector<HTMLElement>(`[data-terminal="${held}"]`) ?? card.querySelector<HTMLElement>("h3"))?.focus({
        preventScroll: true,
      });
  }

  function drawMap(v: TerminalSheetView) {
    if (!map) return;
    const near = close(v);
    // One no ferry goes to has a card, and the terminal in use is the selected one.
    const selected = tapped.find((id) => reached(v, id)) ?? current(v);
    // Where room runs out, the names that matter most are placed first.
    const rank = (id: string) =>
      id === selected ? 0 : stop === "to" && id === v.from ? 1 : !reached(v, id) ? 5 : near.includes(id) ? 2 : 3;
    const dots = v.terminals
      .flatMap((x) => {
        const p = points.get(x.id);
        return p ? [{ id: x.id, ...p, short: x.shortName, reached: reached(v, x.id) }] : [];
      })
      .sort((a, b) => rank(a.id) - rank(b.id));
    const lines: [string, string][] =
      stop === "from"
        ? (selected ? (byId(v, selected)?.destinations ?? []) : []).map((d) => [selected ?? "", d])
        : (v.known ? v.destinations : []).map((d) => [v.from ?? "", d]);
    map.draw({ dots, selected, from: stop === "to" ? v.from : null, lines, you: v.you });
    drawView(v);
  }

  /** `Whole Bay`, or the way back in. */
  function drawView(v: TerminalSheetView) {
    const near = close(v).length > 0;
    show(wide, map !== null && (shows !== "all" || near));
    setText(wide, t(shows === "all" ? "picker.nearMe" : "picker.wholeBay"));
  }

  function look(v: TerminalSheetView, to: "near" | "all" | "trip", moves: boolean) {
    shows = to;
    const all = v.terminals.map((x) => x.id);
    if (to === "near") map?.show(close(v), true, moves);
    else if (to === "all") map?.show(all, false, moves);
    else map?.show(pickerOpening([], v.from, v.destinations, all), false, moves);
    drawView(v);
  }

  async function openMap() {
    const mine = ++opening;
    const late = () => mine !== opening;
    const fail = () => {
      if (late()) return;
      show(off, true);
      dlg.classList.toggle("no-map", !map);
    };
    show(off, false);
    dlg.classList.remove("no-map");
    try {
      const [table, { createTerminalMap }] = await Promise.all([deps.table(), import("./terminal-map")]);
      if (late()) return;
      points = new Map(
        Object.entries(table?.terminals ?? {}).flatMap(([id, x]) => {
          const p = x.walk.pointsE6[0];
          return p ? [[id, { lat: p[0] / 1e6, lon: p[1] / 1e6 }] as const] : [];
        }),
      );
      if (!points.size) {
        fail();
        return;
      }
      map = createTerminalMap({
        host: $("terminal-canvas"),
        dots: $("terminal-dots"),
        apiBase: deps.apiBase,
        lang: uiLang,
        onTap: (ids) => {
          const v = deps.view();
          tapped = ids;
          drawCard(v);
          drawMap(v);
          side.scrollTop = 0;
          (card.querySelector<HTMLElement>("button") ?? card.querySelector<HTMLElement>("h3"))?.focus({
            preventScroll: true,
          });
        },
        onCloser: () => {
          shows = "closer";
          drawView(deps.view());
        },
        failed: fail,
        landed: () => {
          if (!late()) show(off, false);
        },
      });
      const v = deps.view();
      drawMap(v);
      look(v, stop === "to" && v.from ? "trip" : close(v).length ? "near" : "all", false);
    } catch {
      fail();
    }
  }

  const picked = (e: Event) => {
    const id = (e.target as HTMLElement).closest<HTMLElement>("[data-terminal]")?.dataset.terminal;
    if (id === undefined) return;
    deps.pick(stop, id || null);
    dlg.close("picked");
  };
  list.addEventListener("click", picked);
  card.addEventListener("click", picked);
  wide.addEventListener("mousedown", (e) => {
    e.preventDefault();
  });
  wide.addEventListener("click", () => {
    look(deps.view(), shows === "all" ? "near" : "all", true);
  });
  one(dlg, "[data-close]", HTMLButtonElement).addEventListener("click", () => {
    dlg.close();
  });
  dlg.addEventListener("click", (e) => {
    // A tap outside, on the backdrop.
    if (e.target === dlg) dlg.close();
  });
  const removeMap = () => {
    opening++;
    room.disconnect();
    map?.remove();
    map = null;
  };
  dlg.addEventListener("close", removeMap);
  // The connection is back: the map that didn't load gets another go.
  window.addEventListener("online", () => {
    if (!dlg.open || off.hidden) return;
    removeMap();
    void openMap();
  });

  return {
    open(which: Stop) {
      const v = deps.view();
      stop = which;
      drawTitle();
      tapped = [];
      drawCard(v);
      drawList(v);
      show(wide, false);
      const keys = document.activeElement?.matches(":focus-visible") ?? false;
      dlg.showModal();
      side.scrollTop = 0;
      // On the choice in use; with a finger or a mouse, the list stays at its top.
      list.querySelector<HTMLElement>('[aria-pressed="true"]')?.focus({ preventScroll: !keys });
      // Large text or a low window hides the map: nothing of it loads until it has room.
      room.observe(pane);
    },
    /** The timetable, the location or the language changed while it is open. */
    update() {
      if (!dlg.open) return;
      const v = deps.view();
      drawTitle();
      drawList(v);
      drawCard(v);
      drawMap(v);
    },
  };
}
