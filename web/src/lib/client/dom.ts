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

const SVG_NS = "http://www.w3.org/2000/svg";

type Attrs = Record<string, string | number>;

/** An SVG element, as `h` makes an HTML one. */
export function s<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Attrs = {},
  ...children: (SVGElement | string)[]
): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  el.append(...children);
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

/** The bell used on rows and the reminder button (outline, or filled when armed). */
export const bellIcon = (filled: boolean): SVGSVGElement =>
  s(
    "svg",
    {
      viewBox: "0 0 24 24",
      width: 20,
      height: 20,
      "aria-hidden": "true",
      class: filled ? "bell bell-on" : "bell",
    },
    s("path", {
      d: "M12 3.5a5 5 0 0 0-5 5v3.2c0 1-.4 2-1.1 2.8L4.6 16h14.8l-1.3-1.5c-.7-.8-1.1-1.8-1.1-2.8V8.5a5 5 0 0 0-5-5ZM9.8 18.5a2.3 2.3 0 0 0 4.4 0",
      "stroke-linejoin": "round",
      "stroke-linecap": "round",
    }),
  );

const CAPACITY = {
  people: {
    box: "3 2 18 20",
    width: "11",
    paths: ["M15.2 7.2a3.2 3.2 0 1 1-6.4 0a3.2 3.2 0 1 1 6.4 0Z", "M5.6 20c0-4.2 2.6-6.6 6.4-6.6s6.4 2.4 6.4 6.6Z"],
  },
  // The mode row's bicycle (build/mode-glyphs.ts).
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
  return s(
    "svg",
    { viewBox: box, width, height: 12, "aria-hidden": "true", class: `cap-${what}` },
    ...paths.map((d) => s("path", { d })),
  );
}

/** The ring and the line that ⓘ and the no-service glyph share. */
const RING = { cx: 10, cy: 10, r: 8.6, fill: "none", stroke: "currentColor", "stroke-width": 1.6 };
const LINE = { stroke: "currentColor", "stroke-width": 1.8, "stroke-linecap": "round" };

/** The ⓘ that leads a note or a notice (15 px, in the accent via currentColor). */
export const infoIcon = (): SVGSVGElement =>
  s(
    "svg",
    { viewBox: "0 0 20 20", width: 15, height: 15, "aria-hidden": "true", class: "info" },
    s("circle", RING),
    s("path", { d: "M10 9v5", ...LINE }),
    s("circle", { cx: 10, cy: 6.2, r: 1.1, fill: "currentColor" }),
  );

/**
 * The no-service glyph: the ⓘ's ring with a slash (SF Symbol `nosign`,
 * Material `block`). Same size and color as ⓘ, so NO_SERVICE differs by
 * shape, never by color, and it is announced as "No service".
 */
export const noServiceIcon = (label: string): SVGSVGElement =>
  s(
    "svg",
    { viewBox: "0 0 20 20", width: 15, height: 15, role: "img", "aria-label": label, class: "info no-service" },
    s("circle", RING),
    s("path", { d: "M4.2 4.2 15.8 15.8", ...LINE }),
  );

/** The ✕ of a dismiss or close button (16 px, in the button's color). */
export const closeIcon = (): SVGSVGElement =>
  s(
    "svg",
    { viewBox: "0 0 24 24", width: 16, height: 16, "aria-hidden": "true" },
    s("path", {
      d: "M6 6l12 12M18 6 6 18",
      fill: "none",
      stroke: "currentColor",
      "stroke-width": 2,
      "stroke-linecap": "round",
    }),
  );

/** Water with a wave along its top, wider than any panel; CSS crops and centres it. */
export const waterSvg = (): SVGSVGElement =>
  s(
    "svg",
    { viewBox: "0 0 1440 20", width: 1440, height: 20 },
    s("path", { d: `M0 4${"q9-7 18 0t18 0".repeat(40)}V20H0Z` }),
  );

/** A tray with an arrow out of it, in the text's color. */
export const shareSvg = (): SVGSVGElement =>
  s(
    "svg",
    {
      viewBox: "0 0 24 24",
      width: 22,
      height: 22,
      fill: "none",
      stroke: "currentColor",
      "stroke-width": 1.8,
      "stroke-linecap": "round",
      "stroke-linejoin": "round",
      "aria-hidden": "true",
    },
    s("path", { d: "M12 15V3M8 7l4-4 4 4M8 10.5H6v10h12v-10h-2" }),
  );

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
