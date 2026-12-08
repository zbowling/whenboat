// The full timetable as its own scroll area beside the answer (from 720 px,
// the `45em` breakpoint), and the next boat centred when a phone follows
// `Full timetable` down the page. Detail: ../docs/platforms/web.md
// "The timetable beside the answer".
//
// Which row is centred and when it moves are pure rules (`centerTarget`,
// `centerTop`, `CenterPolicy`, pinned by test/tt-scroll.test.ts); the
// controller below only measures and scrolls. Display only: nothing here
// feeds the answer, a row's words or an alert. Attributes and classes only
// (no `style=`, no `el.style`).

/** The row fields the centring rule reads. */
export interface CenterRow {
  sailingId: string;
  kind: string;
  isAnswer: boolean;
}

/**
 * The row to centre: the answer's boat, else the first row that hasn't
 * departed (in list order: today's, then the next days'). Null when every
 * listed row has departed or nothing is listed: the list stays where it is.
 */
export function centerTarget(rows: readonly CenterRow[]): string | null {
  return (rows.find((r) => r.isAnswer) ?? rows.find((r) => r.kind !== "departed"))?.sailingId ?? null;
}

/**
 * The scroll offset that puts an item (its top and height in the list's
 * content, px) in the middle of the visible area, kept inside what can
 * scroll: the first rows can't come lower than the top, the last no higher
 * than the bottom.
 */
export function centerTop(view: { height: number; scrollHeight: number }, item: { top: number; height: number }) {
  const max = Math.max(0, view.scrollHeight - view.height);
  const top = item.top + item.height / 2 - view.height / 2;
  return Math.round(Math.min(max, Math.max(0, top)));
}

/**
 * Why the list moves by itself, if it does:
 * - `open`: first shown (a jump);
 * - `trip`: a new trip on screen (glides, unless Reduce Motion);
 * - `follow`: untouched, the boat to centre changed (the next boat sailed,
 *   or there was none before): glides, unless Reduce Motion;
 * - `layout`: untouched, the list's size changed under the same boat (the
 *   window, a row's line, the connections note): a jump that keeps it centred.
 */
export type CenterMove = "open" | "trip" | "follow" | "layout";

/**
 * Whether the list moves itself. It centres on open and on every new trip
 * (the pair on screen). Until the rider scrolls it, it keeps the next boat
 * centred: it follows when that boat changes and when the list's size does.
 * A redraw with the same boat and the same size (a minute tick) never moves
 * it. Once the rider has scrolled (or a notification asked for a day), only
 * a new trip moves it again.
 */
export class CenterPolicy {
  private key: string | null = null;
  private centred: string | null = null;
  private size: string | null = null;
  private touched = false;

  /**
   * For the trip `key`, the row `target` and the list's `size` (any string
   * that changes when its height or its content's does): the move to make
   * now, or null to stay put.
   */
  decide(key: string, target: string | null, size: string): CenterMove | null {
    let move: CenterMove | null = null;
    if (key !== this.key) {
      move = this.key === null ? "open" : "trip";
      this.key = key;
      this.centred = null;
      this.touched = false;
    }
    if (this.touched || target === null) return null;
    if (!move) {
      if (target !== this.centred) move = this.centred === null ? "open" : "follow";
      else if (size !== this.size) move = "layout";
      else return null;
    }
    this.centred = target;
    this.size = size;
    return move;
  }

  /** The rider scrolled the list: leave it where they put it. */
  touch() {
    this.touched = true;
  }

  /** A notification asked for one of `key`'s days: the list shows it and stays there. */
  hold(key: string) {
    if (key !== this.key) {
      this.key = key;
      this.centred = null;
    }
    this.touched = true;
  }

  /** Forget the trip, so the next `decide` centres (the list just became a scroll area). */
  reset() {
    this.key = null;
    this.centred = null;
    this.size = null;
    this.touched = false;
  }
}

/** Keys that scroll a focused scroll area (Space only on the area itself: on a row it presses it). */
const SCROLL_KEYS = new Set(["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End"]);

export interface TimetableScroll {
  /**
   * After the list is drawn: keep `target` centred if the policy says so.
   * `day` (a notification's service date) shows that day's heading at the
   * top instead and holds the list there. True when it did; false (no
   * scroll area, the day not listed) leaves the day to the caller.
   */
  update(key: string, target: string | null, day?: string | null): boolean;
  /**
   * `Full timetable` on a phone: the page scrolled so the next boat is in
   * the middle of the window (never past the timetable's heading), focus on
   * the timetable. False when there's nothing to do it for (two columns, no
   * row), so the link's own jump happens instead.
   */
  reveal(section: HTMLElement): boolean;
}

/**
 * `list` is the scroll area (`#tt-days`); `frame` wraps it and carries the
 * fade flags (`data-above`, `data-below`). Under 720 px the list is part of
 * the page: no scroll area, no tab stop, no group.
 */
export function createTimetableScroll(list: HTMLElement, frame: HTMLElement): TimetableScroll {
  const wide = matchMedia("(min-width: 45em)");
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");
  const policy = new CenterPolicy();
  let last: { key: string; target: string | null } | null = null;

  /** In the two-column layout, and laid out (a hidden timetable has no height). */
  const scrolls = () => wide.matches && list.clientHeight > 0;

  function setMode() {
    if (wide.matches) {
      // A focusable group so the keys scroll it. Named by the trip under the
      // heading (`San Francisco → Alameda Seaplane`): the region around it
      // is already `Timetable`.
      list.setAttribute("tabindex", "0");
      list.setAttribute("role", "group");
      list.setAttribute("aria-labelledby", "tt-sub");
    } else {
      for (const a of ["tabindex", "role", "aria-labelledby"]) list.removeAttribute(a);
    }
  }

  /**
   * The fades and the stuck day heading follow the scroll position. Cheap
   * (a handful of days), so straight from each scroll event, which the
   * browser sends at most once a frame.
   */
  function shade() {
    const on = scrolls();
    const top = list.scrollTop;
    const above = on && top > 1;
    const below = on && top + list.clientHeight < list.scrollHeight - 1;
    flag(frame, "data-above", above);
    flag(frame, "data-below", below);
    // The heading pinned at the top: the last day whose section starts above
    // the scroll position. It carries the top fade under it.
    let stuck: HTMLElement | null = null;
    if (above)
      for (const day of list.querySelectorAll<HTMLElement>(".tt-day"))
        if (day.offsetTop < top) stuck = day.querySelector<HTMLElement>(".tt-h");
    for (const h of list.querySelectorAll<HTMLElement>(".tt-h")) flag(h, "data-stuck", h === stuck);
  }

  /** The sailing's row group (its row and any connection line under it). */
  function item(target: string) {
    const row = list.querySelector<HTMLElement>(`[data-sailing-row="${CSS.escape(target)}"]`);
    return row?.closest<HTMLElement>("tbody") ?? row;
  }

  function center() {
    shade();
    if (!last || !scrolls()) return;
    const { key, target } = last;
    const move = policy.decide(key, target, `${list.clientHeight}/${list.scrollHeight}`);
    if (!move || target === null) return;
    const el = item(target);
    if (!el) return;
    const box = list.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    const top = centerTop(
      { height: list.clientHeight, scrollHeight: list.scrollHeight },
      { top: r.top - box.top - list.clientTop + list.scrollTop, height: r.height },
    );
    const glide = (move === "trip" || move === "follow") && !reduce.matches;
    if (Math.abs(list.scrollTop - top) >= 1) list.scrollTo({ top, behavior: glide ? "smooth" : "instant" });
  }

  // The rider's own scrolling. A scroll event alone can't tell theirs from
  // ours, so it only redraws the fades; these say it was them. Opening a
  // row's sheet (a click, Enter or Space on it) isn't scrolling.
  const touch = () => {
    policy.touch();
  };
  list.addEventListener("wheel", touch, { passive: true });
  list.addEventListener("touchmove", touch, { passive: true });
  list.addEventListener("keydown", (e) => {
    if (SCROLL_KEYS.has(e.key) || (e.key === " " && e.target === list)) touch();
  });
  // A Tab onto a row scrolls it into view: theirs too. Focus a click gives,
  // or a closing sheet hands back to its row, isn't.
  let tabbed = false;
  document.addEventListener("keydown", (e) => (tabbed = e.key === "Tab"), { capture: true });
  document.addEventListener("pointerdown", () => (tabbed = false), { capture: true });
  list.addEventListener("focusin", (e) => {
    if (tabbed && e.target !== list) touch();
  });
  list.addEventListener("pointerdown", (e) => {
    if (e.target === list) touch(); // the scrollbar; a row's tap opens its sheet
  });
  list.addEventListener("scroll", shade, { passive: true });
  // The window or the column changing height (the connections note, an
  // advisory): untouched, the next boat stays centred.
  new ResizeObserver(center).observe(list);

  setMode();
  wide.addEventListener("change", () => {
    setMode();
    // Just became a scroll area: centre as on open.
    policy.reset();
    center();
  });

  return {
    update(key, target, day) {
      last = { key, target };
      if (day && scrolls()) {
        const h = list.querySelector<HTMLElement>(`[data-date="${CSS.escape(day)}"]`);
        if (h) {
          policy.hold(key);
          list.scrollTo({ top: h.offsetTop, behavior: "instant" });
          shade();
          return true;
        }
      }
      center();
      return false;
    },

    reveal(section) {
      if (wide.matches || !last?.target) return false;
      const el = item(last.target);
      if (!el) return false;
      const r = el.getBoundingClientRect();
      const s = section.getBoundingClientRect();
      const margin = parseFloat(getComputedStyle(section).scrollMarginTop) || 0;
      // The row's middle in the window's middle, but never below the
      // heading: with no boat gone yet the page lands as the link would.
      const top = Math.max(s.top - margin, r.top + r.height / 2 - innerHeight / 2) + scrollY;
      scrollTo({ top: Math.round(top), behavior: "instant" });
      section.focus({ preventScroll: true });
      if (location.hash !== "#timetable") history.pushState(history.state, "", "#timetable");
      return true;
    },
  };
}

function flag(el: HTMLElement, name: string, on: boolean) {
  if (on) el.setAttribute(name, "");
  else el.removeAttribute(name);
}
