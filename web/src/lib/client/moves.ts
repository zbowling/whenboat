// The board's small moves (docs/design/motion-accessibility.md, "Small
// moves"): what appears pops in, what goes away pops out, and what is left
// glides to its new place. Each redraw of the board stays immediate; the moves
// play over the finished page, so nothing waits for them. Under
// `prefers-reduced-motion` nothing here runs.

const POP_MS = 320;
const OUT_MS = 150;
const GLIDE_MS = 300;
/** A row waits this much longer than the one above it. */
const STAGGER_MS = 35;
/** Quick at first, then it settles. */
const SETTLE = "cubic-bezier(0.2, 0.8, 0.2, 1)";
/** A little past its size, then back. */
const SPRING = "cubic-bezier(0.34, 1.4, 0.64, 1)";
/** Less than this is not a move. */
const STILL_PX = 1;

/** Pieces that are always there, or go with a tap that already says so: these leave no copy behind. */
const FIXED = ".answer, .answer-actions, .route, .upcoming, .foot, #sea, #more, [data-sailing-row]";

/** What pops and glides: the column's blocks and rows, parents before what is in them. */
const PIECES = [
  ".clock-col > :not(noscript, .ghost)",
  ".route-block > :not(#loc-note)",
  "#rows [data-sailing-row]",
  "#more",
  "#notes > li:not(.vh)",
  "#status",
  "#panel-boat",
  ".answer-actions",
  ".answer-actions > *",
  "#sea",
].join(",");

interface Place {
  el: HTMLElement;
  /** From the column's own corner, so a scroll is no move. */
  box: DOMRect;
  /** Taken before the draw, which may empty what it hides. */
  copy: HTMLElement | null;
}

/** Rows and notes are made again on every change, so they are known by what they say. */
const key = (el: HTMLElement) =>
  el.dataset.sailingRow !== undefined
    ? `row:${el.dataset.sailingRow}`
    : el.parentElement?.id === "notes"
      ? `note:${el.textContent}`
      : el;

export interface Moves {
  /** Draws the board, then plays the way there from what was on screen. */
  around(draw: () => void): void;
  /** The two stops trade places, and the arrows turn over. */
  flip(): void;
  /** The mode row's capsule slides here from the way chosen before. */
  slideMode(from: HTMLElement | null, to: HTMLElement | null): void;
}

export function createMoves(column: HTMLElement): Moves {
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");
  const allowed = () => !reduce.matches && document.visibilityState === "visible" && column.getClientRects().length > 0;
  /** The first answer is simply there: only a change after it moves. */
  let drawn = false;

  function places(copies: boolean): Map<HTMLElement | string, Place> {
    const found = new Map<HTMLElement | string, Place>();
    const origin = column.getBoundingClientRect();
    for (const el of column.querySelectorAll<HTMLElement>(PIECES)) {
      const r = el.getBoundingClientRect();
      if (r.height === 0) continue;
      const box = new DOMRect(r.x - origin.x, r.y - origin.y, r.width, r.height);
      found.set(key(el), { el, box, copy: copies && !el.matches(FIXED) ? copyOf(el) : null });
    }
    return found;
  }

  /** A copy that can't be touched, read or found by id. A note keeps its list around it, for its looks. */
  function copyOf(el: HTMLElement): HTMLElement {
    const copy = el.cloneNode(true) as HTMLElement;
    const ghost =
      el instanceof HTMLLIElement && el.parentElement ? (el.parentElement.cloneNode(false) as HTMLElement) : copy;
    if (ghost !== copy) ghost.append(copy);
    for (const x of [ghost, ...ghost.querySelectorAll("[id], [role]")]) {
      x.removeAttribute("id");
      x.removeAttribute("role");
    }
    ghost.setAttribute("aria-hidden", "true");
    ghost.inert = true;
    ghost.classList.add("ghost");
    return ghost;
  }

  function popOut(ghost: HTMLElement, box: DOMRect) {
    ghost.style.setProperty("width", `${box.width}px`);
    column.append(ghost);
    // It is placed against the page, not the column: put it back over where it was.
    const origin = column.getBoundingClientRect();
    const at = ghost.getBoundingClientRect();
    ghost.style.setProperty("left", `${origin.x + box.x - at.x}px`);
    ghost.style.setProperty("top", `${origin.y + box.y - at.y}px`);
    const done = () => {
      ghost.remove();
    };
    ghost
      .animate([{ opacity: 1 }, { opacity: 0, transform: "scale(0.96)" }], {
        duration: OUT_MS,
        easing: "ease-in",
        fill: "forwards",
      })
      .finished.then(done, done);
  }

  const glides = new Set<Animation>();

  function glide(el: HTMLElement, frames: Keyframe[]) {
    const move = el.animate(frames, { duration: GLIDE_MS, easing: SETTLE });
    glides.add(move);
    const done = () => glides.delete(move);
    move.finished.then(done, done);
  }

  function play(before: Map<HTMLElement | string, Place>, after: Map<HTMLElement | string, Place>) {
    /** How far each piece starts from its place; what is inside it only moves the rest of the way. */
    const shift = new Map<Element, number>();
    const carried = (el: Element) => {
      for (let p = el.parentElement; p && p !== column; p = p.parentElement) {
        const d = shift.get(p);
        if (d !== undefined) return d;
      }
      return 0;
    };
    let fresh = 0;
    /** The answer panel grows or shrinks to its new height, and carries what is under it. */
    let panel: { el: HTMLElement; grew: number } | null = null;
    for (const [k, { el, box }] of after) {
      const was = before.get(k);
      if (!was) {
        const row = el.dataset.sailingRow !== undefined;
        // Inside a piece that is itself new, it comes in with that piece.
        if (el.parentElement?.closest("[data-popping]")) continue;
        el.dataset.popping = "";
        const pop = el.animate(
          [
            { opacity: 0, transform: row ? "translateY(10px)" : "scale(0.92)" },
            { opacity: 1, transform: "none" },
          ],
          { duration: POP_MS, delay: row ? STAGGER_MS * fresh++ : 0, easing: row ? SETTLE : SPRING, fill: "backwards" },
        );
        const done = () => {
          delete el.dataset.popping;
        };
        pop.finished.then(done, done);
        shift.set(el, 0);
        continue;
      }
      const under = panel && panel.el !== el && !panel.el.contains(el) && column.contains(el);
      const from = was.box.y - box.y + (under && panel ? panel.grew : 0);
      const own = from - carried(el);
      shift.set(el, from);
      if (Math.abs(own) >= STILL_PX) glide(el, [{ transform: `translateY(${own}px)` }, { transform: "none" }]);
      if (el.classList.contains("answer")) {
        panel = { el, grew: box.height - was.box.height };
        if (Math.abs(panel.grew) >= STILL_PX)
          glide(el, [{ height: `${was.box.height}px` }, { height: `${box.height}px` }]);
      }
    }
    for (const [k, gone] of before) if (!after.has(k) && gone.copy) popOut(gone.copy, gone.box);
  }

  return {
    around(draw) {
      // Read mid-glide, so a second change carries on from where things are.
      const before = drawn && allowed() ? places(true) : null;
      draw();
      drawn = column.parentElement?.dataset.state === "ready";
      if (!before || !drawn) return;
      for (const g of [...glides]) g.cancel();
      play(before, places(false));
    },
    flip() {
      if (!allowed()) return;
      const names = column.querySelectorAll<HTMLElement>(".stop .name");
      const [a, b] = [names[0], names[1]];
      if (!a || !b) return;
      const apart = b.getBoundingClientRect().y - a.getBoundingClientRect().y;
      const swap = (el: HTMLElement, from: number) =>
        el.animate(
          [
            { transform: `translateY(${from}px)`, opacity: 0.3 },
            { transform: "none", opacity: 1 },
          ],
          {
            duration: 380,
            easing: SPRING,
          },
        );
      swap(a, apart);
      swap(b, -apart);
      column
        .querySelector("#flip svg")
        ?.animate([{ transform: "rotate(-180deg)" }, { transform: "none" }], { duration: 380, easing: SPRING });
    },
    slideMode(from, to) {
      if (!drawn || !from || !to || from === to || !allowed()) return;
      const apart = from.getBoundingClientRect().x - to.getBoundingClientRect().x;
      to.animate([{ transform: `translateX(${apart}px)` }, { transform: "none" }], {
        duration: GLIDE_MS,
        easing: SETTLE,
        pseudoElement: "::before",
      });
    },
  };
}
