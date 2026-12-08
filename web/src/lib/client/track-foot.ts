// The answer panel's foot as a track (DRAFT spec,
// docs/design/studies/motion/spec-draft.md): the wave, the leave-by buoy, the
// boats the engine lists, the plank pier to shore drawn over them, and the
// always-reserved boarding label lane (the engine's `Likely boarding` after
// its warning glyph). The same drawing as the apps'
// (TrackFoot.swift, TrackFoot.kt): one inline SVG whose attributes are set
// from `TrackScene.frame`, by one requestAnimationFrame loop that runs only
// while something moves, at most 15 fps for the ambient and every frame
// while a step, a turn or a fade runs, and a few a second while a departed
// boat lingers (spec §17.2). The whole foot is decorative
// (`aria-hidden`, the glyph too): screen readers get the engine's boarding
// sentence (`The 5:20 PM ferry is likely boarding`) in the notes, and the track never carries progress semantics. No inline styles
// (the CSP is `'self'`): only SVG attributes, classes and data attributes.

import { tr } from "../engine/i18n";
import { uiLang } from "./i18n";
import markSvg from "../../../public/mark.svg?raw";
import { TRACK_DOCK_INSET, type Track, type TrackBoardingGlyph } from "../engine/track";
import {
  AmbientWave,
  ambientMode,
  BOW,
  LANE_WIDEST_LABEL,
  laneLines,
  LATER_MARK_SCALE,
  type FrameBoat,
  type FrameLinger,
  type TrackFootInput,
  type TrackFrame,
  TrackScene,
  wavePath,
  waveY,
} from "./track-motion";

const SVG_NS = "http://www.w3.org/2000/svg";
/** Drawing room above the wave box: a boat on a crest, bobbing, reaches about 19 px above it. */
const ABOVE = 26;
/** Ambient-only frames are at least this far apart: 15 fps. */
const AMBIENT_FRAME_SECONDS = 1 / 15;
/** With the ambient off, a lingering boat that has pulled away only fades: 4 frames a second. */
const LINGER_FRAME_SECONDS = 1 / 4;

// The mark's parts, from the generated public/mark.svg (a 100-unit grid, viewBox 0 30 100 50,
// drawn 40 × 20): the hull with its windows, the funnel, the speed dash.
const [HULL = "", FUNNEL = "", DASH = ""] = [...markSvg.matchAll(/ d="([^"]+)"/g)].map((m) => m[1] ?? "");
/** The mark's whole silhouette, windows not cut out: the hull's outer contour and the funnel. */
const SILHOUETTE = `${HULL.split(" M")[0] ?? ""} M${FUNNEL.slice(1)}`;
const MARK_BOX = "scale(.4) translate(0 -30)";
/** Outline strokes, in the mark's grid: 1.5 px, and 1.25 px on the 70 % later-sailing mark. */
const OUTLINE_STROKE = 1.5 / 0.4;
const LATER_STROKE = 1.25 / (0.4 * LATER_MARK_SCALE);
/** A confident `cannot` dashes the outline: 2.5 on, 2 off. */
const CANNOT_DASH = `${2.5 / 0.4} ${2 / 0.4}`;

// Buoy 1, "lamp buoy" (owner decision 2026-12-06, spec §3.2): (0, 0) is the wave line at the
// buoy's x. The float and lower tower, the upper tower (a real 1.8 px gap is the band), the lamp.
const BUOY =
  "M-5.5 -3.6H-3.6L-2.6 -7.4H2.6L3.6 -3.6H5.5V-1.6Q5.5 2.4 1.5 2.4H-1.5Q-5.5 2.4 -5.5 -1.6Z" +
  "M-2.13 -9.2L-1.4 -12H1.4L2.13 -9.2Z" +
  "M-2 -13.8a2 2 0 1 0 4 0a2 2 0 1 0 -4 0Z";
const BUOY_TILT = 6;
/**
 * The engine's boarding glyph, drawn before the label in its own color and size (`currentColor`,
 * em-sized in board.css): a rounded triangle with an exclamation mark, the web's counterpart of the
 * apps' SF Symbol `exclamationmark.triangle` and Material `warning` outline, never a color emoji.
 */
const GLYPHS: Record<TrackBoardingGlyph, () => SVGElement[]> = {
  warning: () => [
    s("path", { class: "t-glyph-edge", d: "M10 2.6L18.4 17.2H1.6Z" }),
    s("path", { class: "t-glyph-edge", d: "M10 7.7V11.7" }),
    s("circle", { cx: 10, cy: 14.4, r: 1.1 }),
  ],
};
const glyphEl = (glyph: TrackBoardingGlyph): SVGSVGElement =>
  s(
    "svg",
    { class: "t-glyph", viewBox: "0 0 20 20", "aria-hidden": "true", focusable: "false", "data-glyph": glyph },
    ...GLYPHS[glyph](),
  );

// Dock 1, "plank pier to shore" (owner decision 2026-12-06): x from the docked boat's bow, y in the wave box.
const DECK_Y = 5;
const PILINGS = [11, 26, 41];

type Attrs = Record<string, string | number>;
function s<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Attrs = {},
  ...children: SVGElement[]
): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  el.append(...children);
  return el;
}

const n = (v: number) => String(Math.round(v * 100) / 100);
/** Sets an attribute only when it changed, so a still frame touches nothing. */
function attr(el: Element, name: string, value: string) {
  if (el.getAttribute(name) !== value) el.setAttribute(name, value);
}

/** The foot at rest with no route: the v3 wave and boat. */
const REST: Track = {
  mode: "rest",
  windowMinutes: 60,
  leaveMarkMinutes: null,
  leaveMark: null,
  boats: [],
  departing: [],
  boarding: null,
  panelSpoken: "",
  nextChange: null,
};

export interface TrackFootDeps {
  /** The injected clock (ms): whether the shown answer is still valid, and where a departed boat lingers. */
  now: () => number;
  /** The rider's Wave motion switch. */
  waveMotion: () => boolean;
}

export interface TrackFoot {
  /**
   * Draws a track computed at `input.now`; null rests (no route). `validUntil`
   * is the earlier of the answer's `nextTextChange` and `track.nextChange`:
   * past it by 2 s with no new track, the foot rests and the ambient settles.
   */
  update(input: TrackFootInput | null, validUntil: number | null): void;
  /** Something the ambient depends on changed (the tab, the Wave motion switch): read it again. */
  refresh(): void;
}

let serial = 0;

export function createTrackFoot(sea: HTMLElement, deps: TrackFootDeps): TrackFoot {
  const id = `track${++serial}`;
  const frameNow = () => performance.now() / 1000;
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");
  const scene = new TrackScene();
  const ambient = new AmbientWave();

  // ── The drawing, back to front (DRAW_ORDER): wave, buoys, boats, pier, wave over the pilings. ──
  const revealRect = s("rect", { x: -4, y: -ABOVE, height: ABOVE + 40 });
  const underRect = s("rect", { x: -4, y: -ABOVE, height: ABOVE + 40 });
  const overRect = s("rect", { y: -ABOVE, height: ABOVE + 40 });
  const waves = [s("path", { class: "t-wave" }), s("path", { class: "t-wave" })] as const;
  const buoysG = s("g");
  const lingerG = s("g");
  const boatsG = s("g");
  const deck = () => s("path", { d: `M3 ${DECK_Y}H62` });
  const bollard = () => s("path", { d: "M8 2.2V3" });
  const piles = [s("path"), s("path")] as const;
  const pierAt = s(
    "g",
    {},
    s(
      "g",
      { class: "t-halo" },
      s("g", { class: "t-deck" }, deck()),
      s("g", { class: "t-bollard" }, bollard()),
      piles[0],
    ),
    s(
      "g",
      { class: "t-ink" },
      s("g", { class: "t-deck" }, deck()),
      s("g", { class: "t-bollard" }, bollard()),
      piles[1],
    ),
  );
  for (const p of piles) p.setAttribute("class", "t-piles");
  const pierG = s("g", { class: "t-pier", opacity: 0 }, pierAt);
  const svg = s(
    "svg",
    { class: "track", focusable: "false" },
    s("clipPath", { id: `${id}-reveal` }, revealRect),
    s("clipPath", { id: `${id}-under` }, underRect),
    s("clipPath", { id: `${id}-over` }, overRect),
    s(
      "g",
      { transform: `translate(0 ${ABOVE})` },
      s("g", { "clip-path": `url(#${id}-reveal)` }, s("g", { "clip-path": `url(#${id}-under)` }, waves[0])),
      buoysG,
      lingerG,
      boatsG,
      pierG,
      s("g", { "clip-path": `url(#${id}-reveal)` }, s("g", { "clip-path": `url(#${id}-over)` }, waves[1])),
    ),
  );
  const label = document.createElement("span");
  label.className = "track-label";
  const measure = document.createElement("span");
  measure.className = "track-measure";
  // The engine's boarding label in the page's language (English: LANE_WIDEST_LABEL).
  const widest = () => (uiLang() === "en" ? LANE_WIDEST_LABEL : tr(uiLang(), "track.likelyBoarding"));
  const measureText = document.createTextNode(widest());
  measure.append(glyphEl("warning"), measureText);
  sea.replaceChildren(svg, label, measure);

  const boatEls = new Map<string, SVGGElement>();
  let drawnWidth = 0;

  function boatEl(b: FrameBoat): SVGGElement {
    let g = boatEls.get(b.id);
    if (!g) {
      const part = (cls: string, d: string) => s("path", { class: cls, d });
      const solid = s(
        "g",
        { class: "t-solid" },
        s("g", { transform: MARK_BOX }, part("t-hull", HULL), part("t-hull", FUNNEL), part("t-dash", DASH)),
      );
      // `panel` fill, an `ink2` stroke and no speed dash (OUTLINE_SPEED_DASH: it belongs to the solid boat).
      const outline = s(
        "g",
        { class: "t-outline" },
        s(
          "g",
          { transform: MARK_BOX, "stroke-width": OUTLINE_STROKE },
          part("t-fill", SILHOUETTE),
          part("t-edge", HULL),
          part("t-edge", FUNNEL),
        ),
      );
      // The later-sailing mark: the whole silhouette at 70 % about the mark's pivot on its waterline (20, 19).
      const later = s(
        "g",
        { class: "t-later" },
        s(
          "g",
          {
            transform: `translate(20 19) scale(${LATER_MARK_SCALE}) translate(-20 -19) ${MARK_BOX}`,
            "stroke-width": LATER_STROKE,
          },
          part("t-edge", SILHOUETTE),
        ),
      );
      g = s("g", { class: "t-boat", "data-boat": b.id }, solid, outline, later);
      boatEls.set(b.id, g);
    }
    return g;
  }

  /**
   * The boat that left (spec §17.2): the mark as an outline, never solid and
   * never dashed, mirrored about its own center so its bow points away from
   * the pier. Dimmed, behind every boat, with no label.
   */
  let lingerEl: SVGGElement | null = null;
  function drawLinger(l: FrameLinger | null) {
    if (!l) {
      lingerEl?.remove();
      lingerEl = null;
      return;
    }
    if (!lingerEl) {
      lingerEl = s(
        "g",
        { class: "t-linger" },
        s(
          "g",
          { class: "t-outline", transform: "translate(40 0) scale(-1 1)" },
          s(
            "g",
            { transform: MARK_BOX, "stroke-width": OUTLINE_STROKE },
            s("path", { class: "t-fill", d: SILHOUETTE }),
            s("path", { class: "t-edge", d: HULL }),
            s("path", { class: "t-edge", d: FUNNEL }),
          ),
        ),
      );
      lingerG.append(lingerEl);
    }
    attr(lingerEl, "transform", `translate(${n(l.x - 20)} ${n(l.top)}) rotate(${n(l.tilt)} 20 19)`);
    attr(lingerEl, "opacity", String(Math.round(l.opacity * 10000) / 10000));
    // For tests and nothing else: the sailing, and where the clock puts it.
    attr(lingerEl, "data-linger", l.id);
    attr(lingerEl, "data-x", n(l.x));
  }

  function draw(f: TrackFrame) {
    const w = f.width;
    if (w !== drawnWidth) {
      const d = wavePath(w);
      for (const p of waves) p.setAttribute("d", d);
      drawnWidth = w;
    }
    const bow = w - TRACK_DOCK_INSET + BOW;
    const shift = `translate(${n((f.phase * w) / 390)} 0)`;
    for (const p of waves) attr(p, "transform", shift);
    // The first data's draw-on, left to right.
    attr(revealRect, "width", n(f.reveal < 1 ? w * f.reveal + 4 : w + 8));
    // The wave again from the bow on (a whole px, so no seam shows): the water runs over the pilings' feet.
    const pier = f.pier > 0.001;
    // The two parts meet at the bow, so the line is never drawn twice.
    attr(underRect, "width", n(pier ? Math.round(bow) + 4 : w + 8));
    attr(overRect, "x", n(Math.round(bow)));
    attr(overRect, "width", pier ? n(w) : "0");
    attr(pierG, "opacity", n(f.pier));
    if (pier) {
      attr(pierAt, "transform", `translate(${n(bow)} 0)`);
      const d = PILINGS.map((dx) => `M${dx} ${DECK_Y}V${n(waveY(bow + dx, w, f.phase) + 1)}`).join("");
      for (const p of piles) attr(p, "d", d);
    }

    while (buoysG.childElementCount > f.buoys.length) buoysG.lastElementChild?.remove();
    f.buoys.forEach((b, i) => {
      const g = buoysG.children[i] ?? buoysG.appendChild(s("g", { class: "t-buoy" }, s("path", { d: BUOY })));
      attr(g, "transform", `translate(${n(b.x)} ${n(b.y)}) rotate(${BUOY_TILT})`);
      attr(g, "opacity", n(b.opacity));
    });

    drawLinger(f.linger);

    const shown = new Set(f.boats.map((b) => b.id));
    for (const [key, g] of boatEls)
      if (!shown.has(key)) {
        g.remove();
        boatEls.delete(key);
      }
    f.boats.forEach((b, i) => {
      const g = boatEl(b);
      if (boatsG.children[i] !== g) boatsG.insertBefore(g, boatsG.children[i] ?? null);
      attr(g, "transform", `translate(${n(b.x - 20)} ${n(b.top)}) rotate(${n(b.tilt)} 20 19)`);
      attr(g, "opacity", n(b.opacity));
      const mark = 1 - b.later;
      const [solid, outline, later] = g.children;
      if (solid) attr(solid, "opacity", n(mark * (1 - b.outline)));
      if (outline) {
        attr(outline, "opacity", n(mark * b.outline));
        attr(outline, "stroke-dasharray", b.dashed ? CANNOT_DASH : "none");
      }
      if (later) attr(later, "opacity", n(b.later));
      // For tests and nothing else: where the timetable puts it, and its look.
      attr(g, "data-x", n(b.x));
      attr(g, "data-look", b.later > 0.5 ? "later" : b.outline > 0.5 ? "outline" : "solid");
    });
  }

  // ── When frames run ──
  let input: TrackFootInput | null = null;
  let validUntil: number | null = null;
  let launched = false;
  let busyEnd: number | null = null;
  let settleEnd: number | null = null;
  let raf = 0;
  let lastDraw = -Infinity;
  let staleTimer = 0;
  let onScreen = true;

  const current = () => validUntil === null || deps.now() < validUntil + 2000;
  const style = () => (reduce.matches ? "reduced" : "full");

  function paint(t: number) {
    scene.prune(t);
    draw(scene.frame(t, ambient, 1 / Math.max(1, devicePixelRatio), deps.now()));
    lastDraw = t;
  }

  function tick() {
    raf = 0;
    const t = frameNow();
    const busy = busyEnd !== null && t < busyEnd;
    const settling = settleEnd !== null && t < settleEnd;
    const flowing = ambient.running || settling;
    // A boat that left is still fading (Wave motion off stops its bob, never the linger).
    const lingering = scene.lingers(deps.now());
    const gap = flowing ? AMBIENT_FRAME_SECONDS : LINGER_FRAME_SECONDS;
    if (busy || t - lastDraw >= gap - 0.002 || !(flowing || lingering)) paint(t);
    if (!busy) busyEnd = null;
    if (!settling) settleEnd = null;
    if (busy || flowing || lingering) raf = requestAnimationFrame(tick);
  }

  function kick() {
    if (!raf && (busyEnd !== null || settleEnd !== null || ambient.running || scene.lingers(deps.now())))
      raf = requestAnimationFrame(tick);
  }

  /** The ambient follows its conditions (spec §7, "When it runs"). */
  function sync(t: number) {
    const mode = ambientMode({
      countdown: scene.isTrack,
      current: current(),
      visible: document.visibilityState === "visible" && onScreen && !document.querySelector("dialog[open]"),
      reduceMotion: reduce.matches,
      waveMotion: deps.waveMotion(),
    });
    if (mode === "off") {
      ambient.reset();
      settleEnd = null;
    } else {
      ambient.run(mode === "run", t);
      settleEnd = mode === "run" ? null : ambient.settleEnd(t);
    }
    sea.dataset.ambient = mode;
  }

  function apply() {
    const width = sea.clientWidth;
    if (width <= 0) return; // not shown (loading, no data): nothing to draw yet
    if (measureText.data !== widest()) measureText.data = widest();
    sea.dataset.lines = String(laneLines(width, measure.getBoundingClientRect().width));
    const t = frameNow();
    const shownInput: TrackFootInput = input ?? { track: REST, now: deps.now(), routeKey: "", variant: "whenboat" };
    scene.apply(shownInput, width, style(), !launched, !current(), t);
    // The draw-on is spent by the first track that counts down, never by a foot at rest.
    if (scene.isTrack) launched = true;
    busyEnd = scene.busyUntil(t);
    // The warning glyph and `Likely boarding` at the berth: the engine's, only while the foot draws its track.
    const boarding = scene.isTrack ? shownInput.track.boarding : null;
    if (boarding !== null && (label.textContent !== boarding.label || label.dataset.glyph !== boarding.glyph)) {
      label.replaceChildren(glyphEl(boarding.glyph), boarding.label);
      label.dataset.glyph = boarding.glyph;
    }
    label.classList.toggle("on", boarding !== null);
    sea.dataset.track = scene.isTrack ? "countdown" : "rest";
    sync(t);
    paint(t);
    kick();
  }

  function refresh() {
    if (drawnWidth <= 0) return;
    const t = frameNow();
    sync(t);
    paint(t);
    kick();
  }

  // Reduce Motion turned on (or off) while the page is open: what is in flight ends at once.
  reduce.addEventListener("change", apply);
  // A new panel width puts everything in its place at once.
  new ResizeObserver(() => {
    if (sea.clientWidth !== drawnWidth) apply();
  }).observe(sea);
  // The foot itself off screen, or a dialog over the board: the ambient settles.
  new IntersectionObserver((entries) => {
    onScreen = entries.at(-1)?.isIntersecting ?? true;
    refresh();
  }).observe(sea);
  new MutationObserver(refresh).observe(document.body, { subtree: true, attributes: true, attributeFilter: ["open"] });

  return {
    update(next, valid) {
      input = next;
      validUntil = valid;
      clearTimeout(staleTimer);
      // One check, just after the answer should have been replaced: no polling.
      if (valid !== null) staleTimer = window.setTimeout(apply, Math.max(0, valid + 2000 - deps.now()) + 50);
      apply();
    },
    refresh,
  };
}
