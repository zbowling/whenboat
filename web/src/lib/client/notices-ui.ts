// The advisory banner above the answer (and above the timetable on a phone),
// and the "Notices for this route" sheet it opens (docs/domain/advisories.md).
// The engine picks and labels the items, and main.ts passes in its selection
// for the route on screen. An item's own words are shown verbatim.

import { type AdvisoryGlyph, type AdvisoryItem, type AdvisorySelection, advisoryLabels } from "../engine/advisory";
import { addDismissed } from "./advisories";
import { $, closeIcon, h, infoIcon, noServiceIcon, setText, show } from "./dom";
import { uiLang } from "./i18n";
import type { KV } from "./storage";

export interface NoticesDeps {
  kv: KV;
  render(): void;
  /** The short names of the route on screen, or null when it has none. */
  routeNames(): { from: string; to: string } | null;
}

export const NO_ADVISORIES: AdvisorySelection = {
  list: [],
  banner: null,
  more: 0,
  moreLabel: null,
  nextChange: null,
};

export function createNotices(deps: NoticesDeps) {
  const advEl = $("advisory");
  // The same banner above the timetable list. CSS shows it only where the
  // timetable sits below the answer; from 720 px the timetable is beside the
  // answer and the banner above the answer serves both.
  const ttAdvEl = $("tt-advisory");
  const banners: readonly [HTMLElement, string][] = [
    [advEl, "adv"],
    [ttAdvEl, "tt-adv"],
  ];
  const noticesDlg = $("notices", HTMLDialogElement);
  const noticesList = $("notices-list");
  let advisorySel = NO_ADVISORIES;
  /** The banner whose header or `N other notices` opened the list: focus goes back to it. */
  let noticesFrom: HTMLElement = advEl;

  const glyph = (g: AdvisoryGlyph, id: string) => {
    const svg = g === "noService" ? noServiceIcon(advisoryLabels(uiLang()).noServiceGlyph) : infoIcon();
    svg.setAttribute("id", id);
    return svg;
  };

  /**
   * What a header is described by for assistive tech: the `No service`
   * glyph (when it's that one; ⓘ is decorative) and the attribution, so a
   * screen reader tabbing to it hears who wrote it, not only the words.
   */
  const describers = (it: AdvisoryItem, glyphId: string, attrId: string) =>
    it.glyph === "noService" ? `${glyphId} ${attrId}` : attrId;

  /** `Details`: the item's https URL, described by its own header. The answer stays in this tab. */
  const moreLink = (url: string, describedBy: string) =>
    h(
      "a",
      { class: "textbtn", href: url, target: "_blank", rel: "noopener noreferrer", "aria-describedby": describedBy },
      advisoryLabels(uiLang()).moreLink,
    );

  const dismissBtn = (key: string, describedBy: string) =>
    h(
      "button",
      {
        type: "button",
        class: "icon-btn dismiss",
        "data-adv-dismiss": key,
        "aria-label": advisoryLabels(uiLang()).dismiss,
        "aria-describedby": describedBy,
      },
      closeIcon(),
    );

  /**
   * One banner: glyph and the header verbatim (it opens the list), then
   * `Details` and `N other notices`, then the quiet attribution, with ✕ at the end.
   * `p` prefixes the ids, so the copy above the timetable has its own.
   */
  function bannerContent(sel: AdvisorySelection, b: AdvisoryItem, p: string) {
    const hid = `${p}-header`;
    const gid = `${p}-glyph`;
    const aid = `${p}-attr`;
    return [
      glyph(b.glyph, gid),
      h(
        "div",
        { class: "adv-body" },
        h(
          "button",
          {
            type: "button",
            class: "adv-header",
            id: hid,
            "data-adv-open": true,
            "aria-haspopup": "dialog",
            "aria-describedby": describers(b, gid, aid),
          },
          b.header,
        ),
        b.url || sel.moreLabel
          ? h(
              "p",
              { class: "adv-actions" },
              b.url ? moreLink(b.url, hid) : null,
              sel.moreLabel
                ? h(
                    "button",
                    { type: "button", class: "textbtn", "data-adv-open": true, "aria-haspopup": "dialog" },
                    sel.moreLabel,
                  )
                : null,
            )
          : null,
        h("p", { class: "adv-attr", id: aid }, b.attribution),
      ),
      dismissBtn(b.dismissKey, hid),
    ];
  }

  function draw(sel: AdvisorySelection) {
    advisorySel = sel;
    const b = sel.banner;
    const key = b
      ? JSON.stringify([uiLang(), b.dismissKey, b.header, b.glyph, b.url, b.attribution, sel.moreLabel])
      : "";
    for (const [el, prefix] of banners) {
      show(el, b !== null);
      if (el.dataset.key === key) continue;
      const focused = el.contains(document.activeElement);
      el.replaceChildren(...(b ? bannerContent(sel, b, prefix) : []));
      el.dataset.key = key;
      // A new banner replaced the focused one (e.g. after a refresh): keep focus in it.
      if (focused && b) el.querySelector<HTMLElement>(".adv-header")?.focus();
    }
    if (noticesDlg.open) {
      if (sel.list.length) drawNotices(sel);
      else noticesDlg.close(); // everything in it ended meanwhile; the close handler places focus
    }
  }

  /** Every visible item, in order, each with its description, link, attribution and ✕. */
  function drawNotices(sel: AdvisorySelection) {
    const names = deps.routeNames();
    setText($("notices-title"), advisoryLabels(uiLang()).listTitle);
    setText($("notices-route"), names ? `${names.from} → ${names.to}` : "");
    const key = JSON.stringify(sel.list);
    if (noticesList.dataset.key === key) return;
    noticesList.replaceChildren(
      ...sel.list.map((it: AdvisoryItem, i) => {
        const hid = `notice-h-${i}`;
        const gid = `notice-g-${i}`;
        const aid = `notice-a-${i}`;
        return h(
          "li",
          { class: "adv-item", "data-key": it.dismissKey },
          glyph(it.glyph, gid),
          h(
            "div",
            { class: "adv-body" },
            h("p", { class: "adv-title", id: hid, "aria-describedby": describers(it, gid, aid) }, it.header),
            it.description ? h("p", { class: "adv-desc" }, it.description) : null,
            it.url ? h("p", { class: "adv-actions" }, moreLink(it.url, hid)) : null,
            h("p", { class: "adv-attr", id: aid }, it.attribution),
          ),
          // ✕ says which notice it dismisses, and whose it is.
          dismissBtn(it.dismissKey, `${hid} ${describers(it, gid, aid)}`),
        );
      }),
    );
    noticesList.dataset.key = key;
  }

  function openNotices(from: HTMLElement) {
    if (!advisorySel.list.length) return;
    noticesFrom = from;
    drawNotices(advisorySel);
    if (!noticesDlg.open) noticesDlg.showModal();
  }

  /** On screen: not hidden, and not in a closed sheet (the timetable's copy). */
  const showing = (el: HTMLElement) => !el.hidden && el.getClientRects().length > 0;

  /**
   * That banner's header if it still shows one, else the main banner's, else the answer's headline. An open
   * timetable covers those last two: there it is the sheet's own ✕.
   */
  function returnFocus(from: HTMLElement) {
    const sheet = document.querySelector<HTMLDialogElement>("#timetable[open]");
    if (sheet && !showing(from)) {
      sheet.querySelector<HTMLElement>("[data-close]")?.focus();
      return;
    }
    const header = [from, advEl]
      .map((el) => (showing(el) ? el.querySelector<HTMLElement>(".adv-header") : null))
      .find((x) => x !== null);
    (header ?? $("headline")).focus();
  }

  /** Dismissed on this device only; the next visible item, if any, takes the banner. */
  function dismissAdvisory(key: string, inList: boolean, from: HTMLElement = noticesFrom) {
    const items = advisorySel.list;
    const at = items.findIndex((x) => x.dismissKey === key);
    addDismissed(deps.kv, key);
    deps.render();
    if (inList && noticesDlg.open) {
      if (!advisorySel.list.length) {
        noticesDlg.close();
        returnFocus(noticesFrom);
        return;
      }
      // Focus the ✕ of the item that took this one's place (or the new last one).
      const btns = noticesList.querySelectorAll<HTMLElement>("[data-adv-dismiss]");
      btns[Math.min(Math.max(at, 0), btns.length - 1)]?.focus();
      return;
    }
    returnFocus(from);
  }

  return {
    draw,
    /** Called after main.ts's own dialog listeners: a close renders first, then places the focus. */
    listen() {
      // A banner: ✕ dismisses; `Details` follows its link; anything else
      // (the header, `N other notices`, the banner itself) opens the list.
      for (const [el] of banners)
        el.addEventListener("click", (e) => {
          const target = e.target as HTMLElement;
          const dismiss = target.closest<HTMLElement>("[data-adv-dismiss]")?.dataset.advDismiss;
          if (dismiss) dismissAdvisory(dismiss, false, el);
          else if (!target.closest("a") && !getSelection()?.toString()) openNotices(el);
        });
      noticesList.addEventListener("click", (e) => {
        const dismiss = (e.target as HTMLElement).closest<HTMLElement>("[data-adv-dismiss]")?.dataset.advDismiss;
        if (dismiss) dismissAdvisory(dismiss, true);
      });
      for (const b of noticesDlg.querySelectorAll("[data-close]")) {
        b.addEventListener("click", () => {
          noticesDlg.close();
        });
      }
      // The dialog returns focus to the control that opened it. A dismissal in
      // the list can redraw the banner and remove that control; then focus would
      // stay on a hidden ✕ inside the closed dialog. Put it on the banner (or
      // the answer) instead.
      noticesDlg.addEventListener("close", () => {
        const a = document.activeElement;
        if (a instanceof HTMLElement && a !== document.body && a.isConnected && !noticesDlg.contains(a)) return;
        returnFocus(noticesFrom);
      });
    },
  };
}
