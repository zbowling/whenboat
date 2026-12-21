// The Live boats sheet on a phone: its handle drags it to any height, and it
// rests at the nearest of three stops (Apple's and Android's `SheetStop`).

export type SheetStop = "low" | "part" | "open";

/** Each stop as a share of the tab's height, as in live.css. */
export const SHARE: Record<SheetStop, number> = { low: 0.2, part: 0.42, open: 0.88 };

/** A tap on the handle: all the way up, or back to part open. */
export const tapped = (stop: SheetStop): SheetStop => (stop === "part" ? "open" : "part");

/** The stop nearest a share of the tab's height. */
export const nearest = (share: number): SheetStop =>
  (Object.keys(SHARE) as SheetStop[]).reduce((a, b) =>
    Math.abs(SHARE[b] - share) < Math.abs(SHARE[a] - share) ? b : a,
  );

/** How far a pointer moves before a press on the handle is a drag, in px. */
const SLOP = 6;

export function dragSheet(
  handle: HTMLElement,
  sheet: HTMLElement,
  area: HTMLElement,
  stop: () => SheetStop,
  rest: (at: SheetStop) => void,
): void {
  let from: { y: number; height: number } | null = null;
  let dragging = false;
  // The click that ends a drag isn't a tap.
  let dragged = false;
  const end = (settle: boolean) => {
    if (dragging && settle) rest(nearest(sheet.getBoundingClientRect().height / area.getBoundingClientRect().height));
    from = null;
    dragging = false;
    sheet.style.maxHeight = "";
    sheet.style.transition = "";
  };
  handle.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    dragged = false;
    from = { y: e.clientY, height: sheet.getBoundingClientRect().height };
    handle.setPointerCapture(e.pointerId);
  });
  handle.addEventListener("pointermove", (e) => {
    if (!from) return;
    const up = from.y - e.clientY;
    if (!dragging && Math.abs(up) < SLOP) return;
    dragging = dragged = true;
    const whole = area.getBoundingClientRect().height;
    const height = Math.min(Math.max(from.height + up, SHARE.low * whole), SHARE.open * whole);
    sheet.style.transition = "none";
    sheet.style.maxHeight = `${String(Math.round(height))}px`;
  });
  handle.addEventListener("pointerup", () => {
    end(true);
  });
  handle.addEventListener("pointercancel", () => {
    end(false);
  });
  handle.addEventListener("click", () => {
    if (!dragged) rest(tapped(stop()));
    dragged = false;
  });
}
