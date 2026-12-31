// The sheet a rider shares a boat from: the picture, what it says, then the
// device's own share sheet, or the link and the picture where there is none.
import type { MapLight } from "./bay-light";
import {
  boatSlug,
  type ShareCard,
  shareCard,
  type ShareKind,
  type SharedBoat,
  shareMessage,
} from "../engine/boat-share";
import type { Clock } from "../engine/types";
import { $, setText, show } from "./dom";
import { tr } from "../engine/i18n";
import { ui, uiLang } from "./i18n";
import type { LiveTerminal, Vessel } from "./live-boats";
import { CARD, paintCard } from "./share-card";

export interface ShareSheetDeps {
  clock: () => Clock;
  timeZone: () => string;
  portrait: (name: string) => string;
  now: () => number;
  /** The sheet closed on the boat with this id. */
  closed: (id: string) => void;
}

/**
 * What of a report can be shared. An arrival only while the boat is on its way to its next stop and
 * the timetable's time there is still ahead.
 * Flow: docs/flows/share-a-boat.md#offer-the-arrival-or-the-boat
 */
export function shareable(v: Vessel, name: (id: string | null) => string | null, now: number): SharedBoat {
  const stop = v.trip?.nextStop ?? null;
  const due = v.trip?.nextStopScheduled ?? null;
  const place = name(stop);
  const coming = v.state !== "docked" && stop !== null && due !== null && place !== null && Date.parse(due) > now;
  return {
    name: v.name,
    seen: v.observedAt,
    // An event dock isn't a terminal, so it brings its own name.
    dock: (v.state === "docked" ? name(v.at) : null) ?? (v.event?.docked ? v.event.name : null),
    arrival: coming ? { id: stop, place, due } : null,
  };
}

/** Flow: docs/flows/share-a-boat.md#draw-the-boat-where-it-is */
export function createShareSheet(deps: ShareSheetDeps) {
  const dlg = $("share-sheet", HTMLDialogElement);
  const picture = $("share-picture", HTMLImageElement);
  const said = $("share-said");
  const save = $("share-save", HTMLAnchorElement);
  const send = $("share-send", HTMLButtonElement);
  const caption = $("share-caption", HTMLTextAreaElement);
  const kinds = [...dlg.querySelectorAll<HTMLInputElement>('input[name="share-kind"]')];

  let boat: SharedBoat | null = null;
  let scene: Promise<HTMLCanvasElement | null> = Promise.resolve(null);
  let file: File | null = null;
  let shown = "";
  let id = "";
  /** The rider has written their own caption: it stays when what's shared changes. */
  let edited = false;
  /** Goes up with each picture asked for: a slower, older one is dropped. */
  let turn = 0;
  let ticker: number | undefined;

  const kind = (): ShareKind => (kinds.find((k) => k.checked)?.value === "arrival" ? "arrival" : "boat");
  const card = (b: SharedBoat): ShareCard =>
    shareCard(b, kind(), deps.timeZone(), deps.clock(), location.origin, uiLang());

  const forget = () => {
    turn++;
    file = null;
    if (shown) URL.revokeObjectURL(shown);
    shown = "";
    show(picture, false);
    show(save, false);
  };

  async function draw() {
    if (!boat) return;
    forget();
    const mine = turn;
    const words = card(boat);
    if (!edited) caption.value = words.text;
    setText($("share-link"), words.url.replace(/^https?:\/\/|\?.*$/g, ""));
    setText(said, ui("share.drawing"));
    // Until the picture is there to go with the words.
    send.disabled = true;
    try {
      const blob = await paintCard(words, await scene, deps.portrait(boat.name));
      if (mine !== turn) return;
      file = new File([blob], `whenboat-${boatSlug(boat.name)}.jpg`, { type: blob.type });
      shown = URL.createObjectURL(file);
      picture.src = shown;
      picture.alt = [words.lead, [words.value, words.period].filter(Boolean).join(" "), words.detail].join(
        tr(uiLang(), "punct.spokenSeparator"),
      );
      save.href = shown;
      save.download = file.name;
      show(picture, true);
      show(save, true);
      setText(said, "");
    } catch {
      if (mine === turn) setText(said, ui("share.failed"));
    }
    if (mine === turn) send.disabled = false;
  }

  async function copy(words: string, done: string) {
    try {
      await navigator.clipboard.writeText(words);
      setText(said, done);
    } catch {
      setText(said, words);
    }
  }
  const copyLink = (url: string) => void copy(url, ui("foot.copied"));
  const message = (b: SharedBoat) => shareMessage(caption.value, card(b).url);

  for (const k of kinds) k.addEventListener("change", () => void draw());
  $("share-copy").addEventListener("click", () => {
    if (boat) copyLink(card(boat).url);
  });
  // For the apps that take only a picture.
  $("share-copy-caption").addEventListener("click", () => {
    if (boat) void copy(message(boat), ui("share.captionCopied"));
  });
  caption.addEventListener("input", () => {
    edited = true;
  });
  /** Flow: docs/flows/share-a-boat.md#hand-it-to-the-device */
  function hand() {
    if (!boat) return;
    const { subject: title, url } = card(boat);
    // The link goes in the message: apps that take a picture often drop a separate link. Mail has the title as its subject.
    const words: ShareData = { title, text: message(boat) };
    const withPicture: ShareData | null = file ? { ...words, files: [file] } : null;
    // Not every browser has these.
    const nav = navigator as Partial<Pick<Navigator, "share" | "canShare">>;
    const data = withPicture && nav.canShare?.call(navigator, withPicture) ? withPicture : words;
    if (!nav.share) {
      copyLink(url);
      return;
    }
    nav.share.call(navigator, data).catch((e: unknown) => {
      // The rider closing the device's sheet is no error.
      if (!(e instanceof DOMException && e.name === "AbortError")) copyLink(url);
    });
  }
  send.addEventListener("click", hand);
  for (const b of dlg.querySelectorAll("[data-close]"))
    b.addEventListener("click", () => {
      dlg.close();
    });
  dlg.addEventListener("close", () => {
    clearInterval(ticker);
    forget();
    boat = null;
    deps.closed(id);
  });

  /** Stops offering the arrival once its time has passed. */
  function watch() {
    if (!boat?.arrival || Date.parse(boat.arrival.due) > deps.now()) return;
    clearInterval(ticker);
    boat = { ...boat, arrival: null };
    show($("share-kinds"), false);
    if (kind() === "boat") return;
    for (const k of kinds) k.checked = k.value === "boat";
    void draw();
  }

  return {
    open(v: Vessel, vessels: readonly Vessel[], terminals: readonly LiveTerminal[], light: MapLight, sky?: number) {
      const names = new Map(terminals.map((t) => [t.id, t.shortName]));
      const b = shareable(v, (id) => (id ? (names.get(id) ?? null) : null), deps.now());
      boat = b;
      id = v.id;
      edited = false;
      setText($("share-title"), ui("share.title", { boat: v.name }));
      for (const k of kinds) k.checked = k.value === (b.arrival ? "arrival" : "boat");
      show($("share-kinds"), b.arrival !== null);
      scene = import("./share-scene")
        .then((m) => m.drawScene(v, vessels, terminals, CARD.width, CARD.height, deps.now(), light, sky))
        // No 3D on this device: the boat's portrait instead.
        .catch(() => null);
      if (b.arrival) ticker = window.setInterval(watch, 1000);
      dlg.showModal();
      void draw();
    },
  };
}
