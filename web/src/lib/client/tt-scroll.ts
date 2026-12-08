// The full timetable as its own scroll area beside the answer (from 720 px,
// the `45em` breakpoint; web/AGENTS.md "The timetable beside the answer").
// Days of rows no longer make the page long: the list scrolls in
// place, opened with the next boat centred.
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
 * Whether the list keeps itself centred. It centres on open and on every
 * new trip (the pair on screen). Until the rider scrolls it, it stays on the
 * next boat: a redraw with the same boat (a minute tick) finds it already
 * there and nothing moves; more days arriving or the next boat sailing
 * re-centres it. Once they have scrolled (wheel, touch, keys, the
 * scrollbar, focus moving into it), only a new trip moves it again.
 */
export class CenterPolicy {
  private key: string | null = null;
  private touched = false;

  /** Whether the list should be centred on `target` now, for the trip `key`. */
  decide(key: string, target: string | null): boolean {
    if (key !== this.key) {
      this.key = key;
      this.touched = false;
    }
    return !this.touched && target !== null;
  }

  /** The rider scrolled the list (or asked for a day): leave it where they put it. */
  touch() {
    this.touched = true;
  }

  /** Forget the trip, so the next `decide` centres (the list just became a scroll area). */
  reset() {
    this.key = null;
    this.touched = false;
  }
}

export interface TimetableScroll {
  /**
   * After the list is drawn: keep `target` centred if the policy says so.
   * A new trip's boat glides into the middle, unless Reduce Motion is on
   * or the list has only just opened; anything else jumps (it is already
   * there on a tick, so nothing moves).
   */
  update(key: string, target: string | null): void;
  /** Something else scrolled the list on purpose (a notification's day). */
  touch(): void;
}

/**
 * `list` is the scroll area (`#tt-days`); `frame` wraps it and carries the
 * fade flags (`data-above`, `data-below`). Under 720 px the list is part of
 * the page: no scroll area, no tab stop, no group, no centring.
 */
export function createTimetableScroll(list: HTMLElement, frame: HTMLElement): TimetableScroll {
  const wide = matchMedia("(min-width: 45em)");
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");
  const policy = new CenterPolicy();
  let last: { key: string; target: string | null } | null = null;
  /** The trip last centred while the list was a scroll area: a different one glides in. */
  let shownKey: string | null = null;

  /** In the two-column layout, and laid out (a hidden timetable has no height). */
  const scrolls = () => wide.matches && list.clientHeight > 0;

  function setMode() {
    if (wide.matches) {
      // A labelled, focusable group: the arrow keys scroll it, and a screen
      // reader names it "Timetable" when focus lands on it.
      list.setAttribute("tabindex", "0");
      list.setAttribute("role", "group");
      list.setAttribute("aria-labelledby", "tt-title");
    } else {
      for (const a of ["tabindex", "role", "aria-labelledby"]) list.removeAttribute(a);
      shownKey = null;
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

  function center() {
    shade();
    if (!last || !scrolls()) return;
    const { key, target } = last;
    if (!policy.decide(key, target) || target === null) return;
    const row = list.querySelector<HTMLElement>(`[data-sailing-row="${CSS.escape(target)}"]`);
    // The sailing's row group (its row and any connection line under it).
    const item = row?.closest<HTMLElement>("tbody") ?? row;
    if (!item) return;
    const box = list.getBoundingClientRect();
    const r = item.getBoundingClientRect();
    const top = centerTop(
      { height: list.clientHeight, scrollHeight: list.scrollHeight },
      { top: r.top - box.top - list.clientTop + list.scrollTop, height: r.height },
    );
    const glide = shownKey !== null && shownKey !== key && !reduce.matches;
    shownKey = key;
    if (Math.abs(list.scrollTop - top) >= 1) list.scrollTo({ top, behavior: glide ? "smooth" : "instant" });
  }

  // The rider's own scrolling. A scroll event alone can't tell theirs from
  // ours, so it only redraws the fades; these say it was them.
  const touch = () => {
    policy.touch();
  };
  list.addEventListener("wheel", touch, { passive: true });
  list.addEventListener("touchmove", touch, { passive: true });
  list.addEventListener("keydown", touch);
  // Focus moving in (a Tab to a row) scrolls it into view: theirs too.
  list.addEventListener("focusin", touch);
  list.addEventListener("pointerdown", (e) => {
    if (e.target === list) touch(); // the scrollbar; a row's tap opens its sheet
  });
  list.addEventListener("scroll", shade, { passive: true });
  new ResizeObserver(shade).observe(list);

  setMode();
  wide.addEventListener("change", () => {
    setMode();
    // Just became a scroll area: centre as on open.
    policy.reset();
    center();
  });

  return {
    update(key, target) {
      last = { key, target };
      center();
    },
    touch,
  };
}

function flag(el: HTMLElement, name: string, on: boolean) {
  if (on) el.setAttribute(name, "");
  else el.removeAttribute(name);
}
