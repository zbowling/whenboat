// Tiny DOM helpers. Text is always set with textContent — never innerHTML —
// so nothing from the network can inject markup.

import { tr } from "../engine/i18n";
import { uiLang } from "./i18n";

/** Element by id, checked at runtime: `$("from", HTMLSelectElement)`. */
export function $(id: string): HTMLElement;
export function $<T extends HTMLElement>(id: string, type: new () => T): T;
export function $(id: string, type: new () => HTMLElement = HTMLElement): HTMLElement {
  const el = document.getElementById(id);
  if (!(el instanceof type)) throw new Error(`#${id} is missing or not a ${type.name}`);
  return el;
}

/** First match inside `root`, or a clear error. */
export function one<T extends Element>(root: ParentNode, selector: string, type: new () => T): T {
  const el = root.querySelector(selector);
  if (!(el instanceof type)) throw new Error(`${selector} is missing or not a ${type.name}`);
  return el;
}

type Child = Node | string | null | undefined | false;

export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | boolean | null | undefined> = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === false || v === null || v === undefined) continue;
    if (k === "class") el.className = String(v);
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const c of children) if (c !== null && c !== undefined && c !== false) el.append(c);
  return el;
}

/** A footnote-style piece: what the line shows, what a screen reader hears, and a link (the attribution). */
export interface Piece {
  text: string;
  spoken: string;
  url: string | null;
}

/**
 * Footnote-style pieces (docs/domain/travel-time.md, "The footnote"),
 * shown and heard. Returns `heard`, the screen reader's words for the pieces
 * before the first link (the engine's spoken forms, joined with `. `), which
 * the caller puts in a visually hidden element just before `shown`; and
 * `shown`, the display nodes: those pieces aria-hidden, then the link named
 * by its spoken words (it opens in a new tab, so the board and what it holds
 * in memory stay open), and later pieces as they read (heard in their spoken
 * form when it differs). Pieces join with an aria-hidden ` · ` whose no-break
 * space keeps the dot off the start of a wrapped line; `leadingDot` puts one
 * before the first piece too.
 */
export function pieces(parts: readonly Piece[], leadingDot = false): { heard: string; shown: Node[] } {
  const link = parts.findIndex((p) => p.url !== null);
  const before = link < 0 ? parts.length : link;
  const shown = parts.flatMap((p, i): Node[] => {
    const dot = i > 0 || leadingDot ? [h("span", { "aria-hidden": "true" }, "\u00a0· ")] : [];
    if (p.url)
      return [
        ...dot,
        h(
          "a",
          {
            href: p.url,
            target: "_blank",
            rel: "noopener noreferrer",
            "aria-label": p.spoken === p.text ? null : p.spoken,
          },
          p.text,
        ),
      ];
    if (i < before) return [...dot, h("span", { "aria-hidden": "true" }, p.text)];
    if (p.spoken === p.text) return [...dot, document.createTextNode(p.text)];
    return [...dot, h("span", { "aria-hidden": "true" }, p.text), h("span", { class: "vh" }, p.spoken)];
  });
  return {
    heard: parts
      .slice(0, before)
      .map((p) => p.spoken)
      .join(tr(uiLang(), "punct.sentenceJoin")),
    shown,
  };
}

/** Sets text only when it changed, so screen readers and layout stay calm. */
export function setText(el: HTMLElement, text: string) {
  if (el.textContent !== text) el.textContent = text;
}

export function show(el: HTMLElement, on: boolean) {
  if (el.hidden === on) el.hidden = !on;
}

const SVG_NS = "http://www.w3.org/2000/svg";
/** The bell used on rows and the reminder button (outline, or filled when armed). */
export function bellIcon(filled: boolean): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", "20");
  svg.setAttribute("height", "20");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("class", filled ? "bell bell-on" : "bell");
  const path = document.createElementNS(SVG_NS, "path");
  path.setAttribute(
    "d",
    "M12 3.5a5 5 0 0 0-5 5v3.2c0 1-.4 2-1.1 2.8L4.6 16h14.8l-1.3-1.5c-.7-.8-1.1-1.8-1.1-2.8V8.5a5 5 0 0 0-5-5ZM9.8 18.5a2.3 2.3 0 0 0 4.4 0",
  );
  path.setAttribute("stroke-linejoin", "round");
  path.setAttribute("stroke-linecap", "round");
  svg.append(path);
  return svg;
}

const CAPACITY = {
  people: {
    box: "3 2 18 20",
    width: "11",
    paths: ["M15.2 7.2a3.2 3.2 0 1 1-6.4 0a3.2 3.2 0 1 1 6.4 0Z", "M5.6 20c0-4.2 2.6-6.6 6.4-6.6s6.4 2.4 6.4 6.6Z"],
  },
  // The mode row's bicycle (index.astro).
  bikes: {
    box: "1 5 22 16",
    width: "17",
    paths: [
      "M9.6 16a3.6 3.6 0 1 1-7.2 0a3.6 3.6 0 1 1 7.2 0Z",
      "M21.6 16a3.6 3.6 0 1 1-7.2 0a3.6 3.6 0 1 1 7.2 0Z",
      "M6 16l3.6-6.8h6.6L18 16",
      "M6 16h5.6l4.6-6.8",
      "M11.6 16L9 7.2",
      "M7.6 7.2h3",
      "M16.2 9.2l-.8-2.6h2.2",
    ],
  },
} as const;

/** The glyph before a boat's most people or bikes; the words are in the cell's heard text. */
export function capacityIcon(what: keyof typeof CAPACITY): SVGSVGElement {
  const { box, width, paths } = CAPACITY[what];
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", box);
  svg.setAttribute("width", width);
  svg.setAttribute("height", "12");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("class", `cap-${what}`);
  for (const d of paths) {
    const path = document.createElementNS(SVG_NS, "path");
    path.setAttribute("d", d);
    svg.append(path);
  }
  return svg;
}

/** The ⓘ that leads a note or a notice (15 px, in the accent via currentColor). */
export function infoIcon(): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 20 20");
  svg.setAttribute("width", "15");
  svg.setAttribute("height", "15");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("class", "info");
  const ring = document.createElementNS(SVG_NS, "circle");
  for (const [k, v] of Object.entries({ cx: "10", cy: "10", r: "8.6", fill: "none", stroke: "currentColor" }))
    ring.setAttribute(k, v);
  ring.setAttribute("stroke-width", "1.6");
  const stem = document.createElementNS(SVG_NS, "path");
  stem.setAttribute("d", "M10 9v5");
  stem.setAttribute("stroke", "currentColor");
  stem.setAttribute("stroke-width", "1.8");
  stem.setAttribute("stroke-linecap", "round");
  const dot = document.createElementNS(SVG_NS, "circle");
  for (const [k, v] of Object.entries({ cx: "10", cy: "6.2", r: "1.1", fill: "currentColor" })) dot.setAttribute(k, v);
  svg.append(ring, stem, dot);
  return svg;
}

/**
 * The no-service glyph: the ⓘ's ring with a slash (SF Symbol `nosign`,
 * Material `block`). Same size and color as ⓘ, so NO_SERVICE differs by
 * shape, never by color, and it is announced as "No service".
 */
export function noServiceIcon(label: string): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 20 20");
  svg.setAttribute("width", "15");
  svg.setAttribute("height", "15");
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", label);
  svg.setAttribute("class", "info no-service");
  const ring = document.createElementNS(SVG_NS, "circle");
  for (const [k, v] of Object.entries({ cx: "10", cy: "10", r: "8.6", fill: "none", stroke: "currentColor" }))
    ring.setAttribute(k, v);
  ring.setAttribute("stroke-width", "1.6");
  const slash = document.createElementNS(SVG_NS, "path");
  slash.setAttribute("d", "M4.2 4.2 15.8 15.8");
  slash.setAttribute("stroke", "currentColor");
  slash.setAttribute("stroke-width", "1.8");
  slash.setAttribute("stroke-linecap", "round");
  svg.append(ring, slash);
  return svg;
}

/** The ✕ of a dismiss or close button (16 px, in the button's color). */
export function closeIcon(): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", "16");
  svg.setAttribute("height", "16");
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS(SVG_NS, "path");
  for (const [k, v] of Object.entries({
    d: "M6 6l12 12M18 6 6 18",
    fill: "none",
    stroke: "currentColor",
    "stroke-width": "2",
    "stroke-linecap": "round",
  }))
    path.setAttribute(k, v);
  svg.append(path);
  return svg;
}

/** Water with a wave along its top, wider than any panel; CSS crops and centres it. */
export function waterSvg(): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 1440 20");
  svg.setAttribute("width", "1440");
  svg.setAttribute("height", "20");
  const path = document.createElementNS(SVG_NS, "path");
  path.setAttribute("d", `M0 4${"q9-7 18 0t18 0".repeat(40)}V20H0Z`);
  svg.append(path);
  return svg;
}

/** A tray with an arrow out of it, in the text's color. */
export function shareSvg(): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, "svg");
  const drawn = {
    viewBox: "0 0 24 24",
    width: "22",
    height: "22",
    fill: "none",
    stroke: "currentColor",
    "stroke-width": "1.8",
    "stroke-linecap": "round",
    "stroke-linejoin": "round",
    "aria-hidden": "true",
  };
  for (const [name, value] of Object.entries(drawn)) svg.setAttribute(name, value);
  const path = document.createElementNS(SVG_NS, "path");
  path.setAttribute("d", "M12 15V3M8 7l4-4 4 4M8 10.5H6v10h12v-10h-2");
  svg.append(path);
  return svg;
}

/** An engine line, shown as its text and heard as its spoken form; hidden with none. */
export function drawSaid(el: HTMLElement, said: { text: string; spoken: string } | null | undefined) {
  if (el.id !== "next") show(el, said != null);
  const key = said ? `${said.text}|${said.spoken}` : "";
  if (el.dataset.key === key && el.childElementCount > 0) return;
  el.dataset.key = key;
  el.replaceChildren(
    ...(said ? [h("span", { "aria-hidden": "true" }, said.text), h("span", { class: "vh" }, said.spoken)] : []),
  );
}
