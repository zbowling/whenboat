// The "Turn on location" sheet, opened by a greyed way of getting there and
// by the link under the route. It asks for nothing until `Use my location`
// is tapped. Where the browser blocks location for the site no page can ask
// again, so it says how to allow it instead.

import { tr } from "../engine/i18n";
import { $, setText, show } from "./dom";
import { uiLang } from "./i18n";

export interface LocationSheetDeps {
  /** The browser said no for this site: a tap can't ask again. */
  blocked(): boolean;
  /** Location is off for the answer; once it isn't, the open sheet closes. */
  off(): boolean;
  /** `Use my location`, inside the tap: the browser may ask only now. */
  use(): void;
  /** `Set a custom time`. */
  custom(): void;
}

/** Flow: docs/flows/time-to-terminal.md#invite-the-rider-to-turn-location-on */
export function createLocationSheet(deps: LocationSheetDeps) {
  const dlg = $("location-sheet", HTMLDialogElement);
  const use = $("location-use", HTMLButtonElement);
  const custom = $("location-custom", HTMLButtonElement);

  function fill() {
    setText($("location-reason"), tr(uiLang(), "location.reason.terminal", { app: "WhenBoat" }));
    const blocked = deps.blocked();
    show($("location-how"), blocked);
    show(use, !blocked);
    // The one thing left to do here leads when the browser can't be asked.
    custom.classList.toggle("btn-primary", blocked);
    custom.classList.toggle("textbtn", !blocked);
  }

  use.addEventListener("click", () => {
    // First, inside this tap.
    deps.use();
    dlg.close("use");
  });
  custom.addEventListener("click", () => {
    dlg.close("custom");
    deps.custom();
  });
  for (const b of dlg.querySelectorAll("[data-close]"))
    b.addEventListener("click", () => {
      dlg.close();
    });

  return {
    open() {
      fill();
      dlg.showModal();
      (use.hidden ? custom : use).focus();
    },
    /** The grant changed while the sheet is open. */
    locationChanged() {
      if (!dlg.open) return;
      if (deps.off()) fill();
      else dlg.close();
    },
  };
}
