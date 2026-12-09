// The answer panel's foot as the stable rail (docs/design/track-continuum.md,
// owner-approved 2026-12-08): the wave, every boat on the timetable within
// the window at its own time, the lamp buoy (your cut-off), the plank pier,
// the caption lane under the wave, and the always-reserved `Likely boarding`
// label. The same drawing as the apps': one inline SVG whose attributes are
// set from `RailScene.frame`, by one requestAnimationFrame loop that runs only
// while something moves (at most 15 fps for the ambient, every frame while a
// step, a slide, a fade or a wobble runs). No inline styles (the CSP is
// `'self'`): only SVG attributes, classes and data attributes.
//
// Accessibility (spec §6): the drawing, the caption and the label are
// `aria-hidden`; the track is a group labelled with the engine's
// `groupLabel`, one element per drawn glyph in the engine's `marks` order,
// each labelled with the mark's spoken sentence (an SVG `rect` with the
// button role: positioned by attributes, as the CSP wants). One tab stop
// (a roving tabindex); Arrow Left and Right, Home and End move along the
// track; Enter and Space show the caption; Esc hides it. Taps and clicks go
// to the nearest glyph along the track within 36 px; a pointer resting 300 ms
// on one shows its caption (spec §5).

import { tr } from "../engine/i18n";
import { uiLang } from "./i18n";
import markSvg from "../../../public/mark.svg?raw";
import {
  type Rail,
  type RailMark,
  TRACK_BERTH_INSET,
  type TrackBoarding,
  type TrackBoardingGlyph,
} from "../engine/track";
import {
  AmbientWave,
  ambientMode,
  CAPTION_INSET_POINTS,
  CAPTION_SECONDS,
  captionLeft,
  captionRuns,
  type CaptionRun,
  type DrawnLook,
  type FrameGlyph,
  HOVER_SECONDS,
  lineWidth,
  nearestTarget,
  type RailFootInput,
  type RailFrame,
  type RailLayer,
  RailScene,
  railTargets,
  type RailTarget,
  wavePath,
  waveY,
  wrapCaption,
} from "./track-motion";

const SVG_NS = "http://www.w3.org/2000/svg";
/** Drawing room above the wave box: a boat on a crest, bobbing, reaches about 19 px above it. */
const ABOVE = 26;
/** The lane's first line: 6 px below the lowest point the wave reaches. */
const LANE_TOP = 28;
/** Ambient-only frames are at least this far apart: 15 fps. */
const AMBIENT_FRAME_SECONDS = 1 / 15;
/** The text inset the boarding label never crosses. */
const LABEL_INSET = 22;
/** The widest boarding label, measured after its warning glyph (English). */
export const LANE_WIDEST_LABEL = "Likely boarding";
/** Measured text gets this much to spare: SVG text and the canvas can differ by a hair. */
const MEASURE_SLACK = 1.03;
/**
 * The hit elements: 44 px wide and 56 tall along the rail (spec §6), from the top of the drawing
 * room (26 px above the foot, inside the panel's 15 px gap and the boat's own room) down to just
 * above the caption's first line, so the keyboard's focus ring never crosses the caption.
 */
const HIT_WIDTH = 44;
const HIT_HEIGHT = 56;
const HIT_TOP = 0;

// The mark's parts, from the generated public/mark.svg (a 100-unit grid, viewBox 0 30 100 50,
// drawn 40 × 20): the hull with its windows, the funnel, the speed dash.
const [HULL = "", FUNNEL = "", DASH = ""] = [...markSvg.matchAll(/ d="([^"]+)"/g)].map((m) => m[1] ?? "");
/** The mark's whole silhouette, windows not cut out: the hull's outer contour and the funnel. */
const SILHOUETTE = `${HULL.split(" M")[0] ?? ""} M${FUNNEL.slice(1)}`;
const MARK_BOX = "scale(.4) translate(0 -30)";
/** Outline strokes, in the mark's grid: 1.5 px. */
const OUTLINE_STROKE = 1.5 / 0.4;
/** Not for you any more: the outline dashed, 2.5 on, 2 off. */
const DASHED = `${2.5 / 0.4} ${2 / 0.4}`;

// Buoy 1, "lamp buoy": (0, 0) is the wave line at the buoy's x. The float and lower tower, the
// upper tower (a real 1.8 px gap is the band), the lamp.
const BUOY =
  "M-5.5 -3.6H-3.6L-2.6 -7.4H2.6L3.6 -3.6H5.5V-1.6Q5.5 2.4 1.5 2.4H-1.5Q-5.5 2.4 -5.5 -1.6Z" +
  "M-2.13 -9.2L-1.4 -12H1.4L2.13 -9.2Z" +
  "M-2 -13.8a2 2 0 1 0 4 0a2 2 0 1 0 -4 0Z";
const BUOY_TILT = 6;
/**
 * The engine's boarding glyph, drawn before the label in its own color and size (`currentColor`,
 * em-sized in board.css): a rounded triangle with an exclamation mark, never a color emoji.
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

// Dock 1, "plank pier to shore": x from the berth (the docked bow), y in the wave box.
const DECK_Y = 5;
const PILINGS = [11, 26, 41];

type Attrs = Record<string, string | number>;
function s<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Attrs = {},
  ...children: (SVGElement | string)[]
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

/** What the foot draws: the engine's rail, its boarding label, and every offered mode's buoy caption (to size the lane). */
export interface TrackFootUpdate extends RailFootInput {
  /** The engine's `track().boarding`: the resting `Likely boarding` label. */
  boarding: TrackBoarding | null;
  /** The buoy's caption for this plan in every mode the picker offers (this one included). */
  buoyCaptions: readonly { title: string; status: string }[];
}

export interface TrackFootDeps {
  /** The injected clock (ms): whether the shown answer is still valid. */
  now: () => number;
  /** The rider's Wave motion switch. */
  waveMotion: () => boolean;
  /** The sailing whose caption shows (null: none, or the buoy's): its row gets the faint wash. */
  echo: (sailingId: string | null) => void;
}

export interface TrackFoot {
  /**
   * Draws a rail computed at `input.now`; null rests (no route). `validUntil`
   * is the earlier of the answer's `nextTextChange` and the rail's
   * `nextChange`: past it by 2 s with no new rail, the foot rests.
   */
  update(input: TrackFootUpdate | null, validUntil: number | null): void;
  /** Something the ambient depends on changed (the tab, the Wave motion switch): read it again. */
  refresh(): void;
}

/** The foot with no route: the v3 wave, at rest. */
const REST: Rail = {
  mode: "rest",
  windowMinutes: 60,
  typicalHeadwayMinutes: null,
  buoyMinutes: null,
  boats: [],
  marks: [],
  groupLabel: "",
  captionWidest: [],
  nextChange: null,
};

let serial = 0;

export function createTrackFoot(sea: HTMLElement, deps: TrackFootDeps): TrackFoot {
  const id = `track${++serial}`;
  const frameNow = () => performance.now() / 1000;
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");
  const scene = new RailScene();
  const ambient = new AmbientWave();

  // ── The drawing, back to front (DRAW_ORDER): wave, missed and departed boats, the buoy, later
  // boats, your boat, the pier, the wave over the pilings; then the caption's tie and the caption. ──
  const revealRect = s("rect", { x: -4, y: -ABOVE, height: ABOVE + 40 });
  const underRect = s("rect", { x: -4, y: -ABOVE, height: ABOVE + 40 });
  const overRect = s("rect", { y: -ABOVE, height: ABOVE + 40 });
  const waves = [s("path", { class: "t-wave" }), s("path", { class: "t-wave" })] as const;
  const layers: Record<Extract<RailLayer, "pastLeave" | "departed" | "buoy" | "later" | "primary">, SVGGElement> = {
    pastLeave: s("g"),
    departed: s("g"),
    buoy: s("g"),
    later: s("g"),
    primary: s("g"),
  };
  const deck = () => s("path", { d: `M3 ${DECK_Y}H62` });
  const bollard = () => s("path", { d: "M8 2.2V3" });
  const piles = [s("path", { class: "t-piles" }), s("path", { class: "t-piles" })] as const;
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
  const pierG = s("g", { class: "t-pier", opacity: 0 }, pierAt);
  const tieLine = s("line", { class: "t-tie" });
  const tieDot = s("circle", { class: "t-tie-dot", r: 1.5 });
  const tieG = s("g", { opacity: 0 }, tieLine, tieDot);
  const capText = s("text", { class: "t-cap" });
  const capG = s("g", { opacity: 0 }, capText);
  const svg = s(
    "svg",
    { class: "track", focusable: "false", "aria-hidden": "true" },
    s("clipPath", { id: `${id}-reveal` }, revealRect),
    s("clipPath", { id: `${id}-under` }, underRect),
    s("clipPath", { id: `${id}-over` }, overRect),
    s(
      "g",
      { transform: `translate(0 ${ABOVE})` },
      s("g", { "clip-path": `url(#${id}-reveal)` }, s("g", { "clip-path": `url(#${id}-under)` }, waves[0])),
      layers.pastLeave,
      layers.departed,
      layers.buoy,
      layers.later,
      layers.primary,
      pierG,
      s("g", { "clip-path": `url(#${id}-reveal)` }, s("g", { "clip-path": `url(#${id}-over)` }, waves[1])),
      tieG,
      capG,
    ),
  );
  // The screen reader's and keyboard's track: a group of one element per drawn glyph.
  // Not a tab stop itself (Chromium would otherwise stop on a labelled SVG group): its boats are.
  const hitsG = s("g", { role: "group", tabindex: -1 });
  const hits = s("svg", { class: "track-hits", hidden: "" }, hitsG);
  const label = document.createElement("span");
  label.className = "track-label";
  label.setAttribute("aria-hidden", "true");
  const measure = document.createElement("span");
  measure.className = "track-measure";
  measure.setAttribute("aria-hidden", "true");
  // The engine's boarding label in the page's language (English: LANE_WIDEST_LABEL).
  const widest = () => (uiLang() === "en" ? LANE_WIDEST_LABEL : tr(uiLang(), "track.likelyBoarding"));
  const measureText = document.createTextNode(widest());
  measure.append(glyphEl("warning"), measureText);
  sea.replaceChildren(svg, hits, label, measure);

  const glyphEls = new Map<string, { g: SVGGElement; looks: Record<DrawnLook, SVGGElement>; hull: SVGGElement }>();
  let drawnWidth = 0;

  function glyphParts(key: string) {
    let el = glyphEls.get(key);
    if (!el) {
      const part = (cls: string, d: string) => s("path", { class: cls, d });
      const solid = s("g", { class: "t-solid" }, part("t-hull", HULL), part("t-hull", FUNNEL), part("t-dash", DASH));
      const outline = s(
        "g",
        { class: "t-outline", "stroke-width": OUTLINE_STROKE },
        part("t-fill", SILHOUETTE),
        part("t-edge", SILHOUETTE),
      );
      const dashed = s(
        "g",
        { class: "t-dashed", "stroke-width": OUTLINE_STROKE, "stroke-dasharray": DASHED },
        part("t-fill", SILHOUETTE),
        part("t-edge", SILHOUETTE),
      );
      const hull = s("g", {}, s("g", { transform: MARK_BOX }, solid, outline, dashed));
      const bead = s("g", { class: "t-bead" }, s("circle", { r: 3 }));
      const ring = s("g", { class: "t-ring" }, s("circle", { r: 3 }));
      const g = s("g", { class: "t-boat", "data-boat": key }, hull, bead, ring);
      el = { g, hull, looks: { solid, outline, dashed, bead, ring } };
      glyphEls.set(key, el);
    }
    return el;
  }

  const buoyEls: SVGGElement[] = [];

  function draw(f: RailFrame) {
    const w = f.width;
    if (w !== drawnWidth) {
      const d = wavePath(w);
      for (const p of waves) p.setAttribute("d", d);
      drawnWidth = w;
    }
    const berth = w - TRACK_BERTH_INSET;
    const shift = `translate(${n((f.phase * w) / 390)} 0)`;
    for (const p of waves) attr(p, "transform", shift);
    attr(revealRect, "width", n(f.reveal < 1 ? w * f.reveal + 4 : w + 8));
    const pier = f.pier > 0.001;
    // The wave again from the berth on (a whole px, so no seam shows): the water runs over the pilings' feet.
    attr(underRect, "width", n(pier ? Math.round(berth) + 4 : w + 8));
    attr(overRect, "x", n(Math.round(berth)));
    attr(overRect, "width", pier ? n(w) : "0");
    attr(pierG, "opacity", n(f.pier));
    if (pier) {
      attr(pierAt, "transform", `translate(${n(berth)} 0)`);
      const d = PILINGS.map((dx) => `M${dx} ${DECK_Y}V${n(waveY(berth + dx, w, f.phase) + 1)}`).join("");
      for (const p of piles) attr(p, "d", d);
    }

    while (buoyEls.length > f.buoys.length) buoyEls.pop()?.remove();
    f.buoys.forEach((b, i) => {
      let g = buoyEls[i];
      if (!g) {
        // Your cut-off, in front of the missed and departed boats on a 3 px panel halo.
        g = s("g", { class: "t-buoy" }, s("path", { class: "t-buoy-halo", d: BUOY }), s("path", { d: BUOY }));
        buoyEls.push(g);
        layers.buoy.append(g);
      }
      attr(g, "transform", `translate(${n(b.x)} ${n(b.y)}) rotate(${n(BUOY_TILT + b.tilt)})`);
      attr(g, "opacity", n(b.opacity));
      attr(g, "data-x", n(b.x));
    });

    const keys = new Set<string>();
    const counts = new Map<string, number>();
    for (const g of f.glyphs) {
      // A boat cross-fading out of a jump has a ghost beside it: each gets its own element.
      const k = counts.get(g.id) ?? 0;
      counts.set(g.id, k + 1);
      const key = k ? `${g.id}#${k}` : g.id;
      keys.add(key);
      drawGlyph(key, g);
    }
    for (const [key, el] of glyphEls)
      if (!keys.has(key)) {
        el.g.remove();
        glyphEls.delete(key);
      }

    // The tie: a hairline from the glyph down to the lane, with a dot at the glyph end.
    if (f.tie) {
      attr(tieLine, "x1", n(f.tie.x));
      attr(tieLine, "x2", n(f.tie.x));
      attr(tieLine, "y1", n(f.tie.y));
      attr(tieLine, "y2", n(LANE_TOP - 2));
      attr(tieDot, "cx", n(f.tie.x));
      attr(tieDot, "cy", n(f.tie.y));
    }
    attr(tieG, "opacity", n(f.tie ? f.tie.opacity : 0));
    attr(capG, "opacity", n(f.caption ? f.caption.opacity : 0));
  }

  function drawGlyph(key: string, f: FrameGlyph) {
    const el = glyphParts(key);
    const layer = f.layer in layers ? layers[f.layer as keyof typeof layers] : layers.later;
    if (el.g.parentNode !== layer) layer.append(el.g);
    attr(el.g, "opacity", n(f.opacity));
    attr(el.hull, "transform", `translate(${n(f.hullX - 20)} ${n(f.hullTop)}) rotate(${n(f.tilt)} 20 19)`);
    for (const l of ["bead", "ring"] as const) attr(el.looks[l], "transform", `translate(${n(f.beadX)} ${n(f.beadY)})`);
    let top: DrawnLook = "solid";
    for (const l of Object.keys(el.looks) as DrawnLook[]) {
      const v = f.weights[l];
      attr(el.looks[l], "opacity", n(v));
      if (v > f.weights[top]) top = l;
    }
    // For tests and nothing else: where the timetable puts it, and its look.
    attr(el.g, "data-bow", n(f.bow));
    attr(el.g, "data-look", top);
  }

  // ── Captions (spec §5) ──
  let input: TrackFootUpdate | null = null;
  let width = 0;
  let targets: RailTarget[] = [];
  let marks = new Map<string, RailMark>();
  let cap: { id: string; hover: boolean; text: string } | null = null;
  let capTimer = 0;
  let hoverTimer = 0;
  let hoverId: string | null = null;
  let canvas: CanvasRenderingContext2D | null = null;

  /** The caption's font, as the lane draws it: the label's size and family. */
  function measurer() {
    const cs = getComputedStyle(label);
    const size = parseFloat(cs.fontSize) || 12;
    canvas ??= document.createElement("canvas").getContext("2d");
    const ctx = canvas;
    return {
      size,
      measure: (text: string, bold: boolean) => {
        if (!ctx) return text.length * size * 0.55;
        ctx.font = `${bold ? 700 : 500} ${size}px ${cs.fontFamily}`;
        return ctx.measureText(text).width * MEASURE_SLACK;
      },
    };
  }

  let laneKey = "";
  /** The lane's lines: the widest caption this plan can show at this width, text size and language, and the boarding label. */
  function laneLines(): number {
    const { size, measure: m } = measurer();
    const rail = input?.rail ?? REST;
    const all = [...rail.captionWidest, ...(input?.buoyCaptions ?? [])];
    const room = width - 2 * CAPTION_INSET_POINTS;
    const labelWidth = measure.getBoundingClientRect().width;
    const key = JSON.stringify([width, size, labelWidth, all]);
    const cached = laneKey === key ? Number(sea.dataset.lines) : null;
    if (cached) return cached;
    let lines = labelWidth * MEASURE_SLACK > width - TRACK_BERTH_INSET - LABEL_INSET ? 2 : 1;
    for (const c of all) lines = Math.max(lines, wrapCaption(captionRuns(c), room, m).length);
    laneKey = key;
    return Math.min(6, lines);
  }

  function captionFor(markId: string): RailMark | null {
    return marks.get(markId) ?? null;
  }

  /** The caption's text and place: centred under its glyph, kept 16 px from the panel's edges. */
  function layoutCaption() {
    const mark = cap ? captionFor(cap.id) : null;
    const shown = cap;
    const at = shown ? targets.find((x) => x.id === shown.id) : undefined;
    if (!shown || !mark || !at) {
      capText.replaceChildren();
      return;
    }
    const { size, measure: m } = measurer();
    const lines = wrapCaption(captionRuns(mark), width - 2 * CAPTION_INSET_POINTS, m);
    const w = Math.max(...lines.map((l) => lineWidth(l, m)));
    const left = captionLeft(at.x, w, width);
    const lh = size * 1.25;
    // The first baseline: the lane's top, half the leading, and the ascent.
    const base = LANE_TOP + size * 0.9;
    capText.replaceChildren(
      ...lines.map((line, i) =>
        s(
          "tspan",
          { x: n(left), y: n(base + i * lh) },
          ...line.map((r: CaptionRun) => s("tspan", { class: r.bold ? "t-cap-title" : "" }, r.text)),
        ),
      ),
    );
    attr(capText, "data-caption", shown.id);
    attr(capText, "data-left", n(left));
  }

  function echo() {
    deps.echo(cap && cap.id !== "buoy" ? cap.id : null);
    label.classList.toggle("capped", cap !== null);
  }

  function hide() {
    clearTimeout(capTimer);
    if (!cap) return;
    cap = null;
    scene.caption(null, frameNow());
    echo();
    kickBusy();
  }

  /** The caption's 4 s: it stays while the keyboard is on its glyph. */
  function arm() {
    clearTimeout(capTimer);
    capTimer = window.setTimeout(() => {
      const f = document.activeElement;
      if (cap && f instanceof SVGElement && f.dataset.mark === cap.id && f.matches(":focus-visible")) arm();
      else hide();
    }, CAPTION_SECONDS * 1000);
  }

  /**
   * Shows `markId`'s caption. A tap or click (not `quiet`) on the glyph whose
   * caption shows hides it, and makes the glyph wobble; a keyboard move is
   * quiet; a hover holds it until the pointer leaves.
   */
  function select(markId: string, o: { quiet?: boolean; hover?: boolean } = {}) {
    const t = frameNow();
    if (!o.hover && !o.quiet && cap && !cap.hover && cap.id === markId) {
      hide();
      return;
    }
    const mark = captionFor(markId);
    if (!mark) return;
    cap = { id: markId, hover: o.hover === true, text: `${mark.title}|${mark.status}` };
    scene.caption(markId, t);
    if (!o.quiet && !o.hover) scene.tap(markId, t);
    if (cap.hover) clearTimeout(capTimer);
    else arm();
    layoutCaption();
    echo();
    kickBusy();
  }

  const localX = (clientX: number) => clientX - sea.getBoundingClientRect().left;
  const nearest = (clientX: number) => nearestTarget(scene.targetsAt(frameNow()), localX(clientX));

  sea.addEventListener("click", (e) => {
    if (!scene.isTrack) return;
    const best = nearest(e.clientX);
    if (best) select(best.id, cap?.hover && cap.id === best.id ? { quiet: true } : {});
    else hide();
  });
  sea.addEventListener("pointermove", (e) => {
    if (e.pointerType !== "mouse" || !scene.isTrack) return;
    const best = nearest(e.clientX)?.id ?? null;
    sea.classList.toggle("pointing", best !== null);
    if (best === hoverId) return;
    hoverId = best;
    clearTimeout(hoverTimer);
    if (cap?.hover && best === null) hide();
    if (best !== null)
      hoverTimer = window.setTimeout(() => {
        if (!cap || cap.hover) select(best, { hover: true });
      }, HOVER_SECONDS * 1000);
  });
  sea.addEventListener("pointerleave", () => {
    clearTimeout(hoverTimer);
    hoverId = null;
    sea.classList.remove("pointing");
    if (cap?.hover) hide();
  });

  // The keyboard: one tab stop, arrows along the track, Enter and Space, Esc.
  const hitEls = new Map<string, SVGRectElement>();
  const byX = () => [...hitEls.values()].sort((a, b) => Number(a.dataset.x) - Number(b.dataset.x));
  hitsG.addEventListener("keydown", (e) => {
    const el = e.target;
    if (!(el instanceof SVGRectElement) || !el.dataset.mark) return;
    const list = byX();
    const i = list.indexOf(el);
    let j: number;
    if (e.key === "ArrowRight") j = Math.min(list.length - 1, i + 1);
    else if (e.key === "ArrowLeft") j = Math.max(0, i - 1);
    else if (e.key === "Home") j = 0;
    else if (e.key === "End") j = list.length - 1;
    else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      select(el.dataset.mark);
      return;
    } else if (e.key === "Escape") {
      if (cap) {
        e.preventDefault();
        hide();
      }
      return;
    } else return;
    e.preventDefault();
    const to = list[j];
    const mark = to?.dataset.mark;
    if (!to || !mark) return;
    for (const r of list) r.tabIndex = r === to ? 0 : -1;
    to.focus();
    select(mark, { quiet: true });
  });
  // An assistive technology's activation arrives as a click on the element.
  hitsG.addEventListener("click", (e) => {
    const el = e.target;
    if (!(el instanceof SVGRectElement) || !el.dataset.mark) return;
    e.stopPropagation();
    select(el.dataset.mark);
  });
  hitsG.addEventListener("focusin", (e) => {
    const el = e.target;
    if (el instanceof SVGRectElement) for (const r of hitEls.values()) r.tabIndex = r === el ? 0 : -1;
  });

  /** One element per drawn glyph and the buoy, in the marks' order, each the mark's spoken sentence. */
  function drawHits(rail: Rail, still: boolean) {
    hits.toggleAttribute("hidden", still || targets.length === 0);
    if (rail.groupLabel) attr(hitsG, "aria-label", rail.groupLabel);
    else hitsG.removeAttribute("aria-label");
    const focused = document.activeElement instanceof SVGRectElement ? document.activeElement.dataset.mark : null;
    const wanted = new Set(targets.map((x) => x.id));
    for (const [k, el] of hitEls)
      if (!wanted.has(k)) {
        el.remove();
        hitEls.delete(k);
      }
    targets.forEach((tg, i) => {
      let el = hitEls.get(tg.id);
      if (!el) {
        el = s("rect", {
          class: "t-hit",
          role: "button",
          width: HIT_WIDTH,
          height: HIT_HEIGHT,
          y: HIT_TOP,
          rx: 10,
          "data-mark": tg.id,
        });
        hitEls.set(tg.id, el);
      }
      if (hitsG.children[i] !== el) hitsG.insertBefore(el, hitsG.children[i] ?? null);
      attr(el, "x", n(tg.x - HIT_WIDTH / 2));
      attr(el, "data-x", n(tg.x));
      attr(el, "aria-label", marks.get(tg.id)?.spoken ?? "");
    });
    // The roving tab stop: the focused element, else the one whose caption shows, else your boat, else the first.
    const lit = rail.boats.find((b) => b.role === "primary")?.sailingId;
    const stop =
      (focused ? hitEls.get(focused) : undefined) ??
      (cap ? hitEls.get(cap.id) : undefined) ??
      (lit ? hitEls.get(lit) : undefined) ??
      hitEls.get(targets[0]?.id ?? "");
    for (const el of hitEls.values()) el.tabIndex = el === stop ? 0 : -1;
  }

  // ── When frames run ──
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
    draw(scene.frame(t, ambient, 1 / Math.max(1, devicePixelRatio)));
    lastDraw = t;
  }

  function tick() {
    raf = 0;
    const t = frameNow();
    const busy = busyEnd !== null && t < busyEnd;
    const settling = settleEnd !== null && t < settleEnd;
    const flowing = ambient.running || settling;
    if (busy || t - lastDraw >= AMBIENT_FRAME_SECONDS - 0.002 || !flowing) paint(t);
    if (!busy) busyEnd = null;
    if (!settling) settleEnd = null;
    if (busy || flowing) raf = requestAnimationFrame(tick);
  }

  function kick() {
    if (!raf && (busyEnd !== null || settleEnd !== null || ambient.running)) raf = requestAnimationFrame(tick);
  }

  function kickBusy() {
    const t = frameNow();
    busyEnd = scene.busyUntil(t);
    paint(t);
    kick();
  }

  /** The ambient follows its conditions. */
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
    const w = sea.clientWidth;
    if (w <= 0) return; // not shown (loading, no data): nothing to draw yet
    width = w;
    if (measureText.data !== widest()) measureText.data = widest();
    const t = frameNow();
    const shownInput: TrackFootUpdate = input ?? {
      rail: REST,
      now: deps.now(),
      routeKey: "",
      boarding: null,
      buoyCaptions: [],
    };
    const rail = shownInput.rail;
    scene.apply(shownInput, w, style(), !launched, !current(), t);
    // The draw-on is spent by the first rail that counts down, never by a foot at rest.
    if (scene.isTrack) launched = true;
    const still = !scene.isTrack;
    marks = new Map(rail.marks.map((m) => [m.id, m]));
    targets = still ? [] : railTargets(rail, w);
    sea.dataset.lines = String(laneLines());
    drawHits(rail, still);
    // The caption follows its sailing: gone with its glyph; re-worded (and its 4 s restarted) when its words change.
    if (cap) {
      const mark = marks.get(cap.id);
      const text = mark ? `${mark.title}|${mark.status}` : "";
      const id = cap.id;
      if (!mark || !targets.some((x) => x.id === id)) hide();
      else if (text !== cap.text || scene.lastSlide) {
        scene.caption(cap.id, t, text !== cap.text);
        cap.text = text;
        if (!cap.hover) arm();
      }
    }
    layoutCaption();
    echo();
    // The warning glyph and `Likely boarding` at the berth: the engine's, only while the foot draws its rail.
    const boarding = scene.isTrack ? shownInput.boarding : null;
    if (boarding !== null && (label.textContent !== boarding.label || label.dataset.glyph !== boarding.glyph)) {
      label.replaceChildren(glyphEl(boarding.glyph), boarding.label);
      label.dataset.glyph = boarding.glyph;
    }
    label.classList.toggle("on", boarding !== null);
    sea.dataset.track = scene.isTrack ? "countdown" : "rest";
    busyEnd = scene.busyUntil(t);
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
  // A new panel width (or text size) puts everything in its place at once.
  new ResizeObserver(() => {
    if (sea.clientWidth !== drawnWidth) apply();
  }).observe(sea);
  new ResizeObserver(() => {
    if (drawnWidth > 0) apply();
  }).observe(measure);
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
