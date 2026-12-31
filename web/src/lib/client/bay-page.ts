// Runs the 3D Bay's own page (src/pages/map/sf.astro) with the scene and files Live boats draws,
// so it always shows the same map. It is lit as by day at any hour, has no boats and asks the API for nothing.
// Rules: docs/platforms/web.md, "Pages".
import { docks, places } from "../../../brand/bay/tables.json";
import catalog from "../../data/sfbay-terminals.json";
import { $ } from "./dom";
import { startPage, ui } from "./i18n";
import type { LiveTerminal } from "./live-boats";
import { shareOf } from "./bay-lots";
import { recoverPage } from "./page-version";
import { openStorage } from "./storage";

/** The terminals, where their docks are drawn. The map names the special event docks itself. */
const terminals: LiveTerminal[] = catalog.terminals.flatMap(({ id, shortName }) => {
  const dock = docks.find((d) => d.at === id);
  return dock && !places.some((p) => p.id === id) ? [{ id, shortName, lat: dock.lat, lon: dock.lon }] : [];
});

const host = $("bay-map", HTMLElement);
const status = $("bay-status", HTMLElement);
const reset = $("bay-reset", HTMLButtonElement);

function failed() {
  host.replaceChildren();
  reset.hidden = true;
  status.dataset.i18n = "map.failed";
  status.textContent = ui("map.failed");
  status.hidden = false;
}

async function open() {
  const { createModel } = await import("./live-model");
  const map = await createModel(
    host,
    host,
    () => ({ left: 0, bottom: 0, cover: 0 }),
    () => "",
    () => undefined,
    () => null,
    failed,
    () => true,
    () => "day",
    () => Date.now(),
    () => undefined,
    () => undefined,
    { label: "map.label", boatless: true, lots: (at, ms) => shareOf(at, null, ms) },
  );
  map.update(terminals, []);
  map.refit();
  // `?at=x,z,metres away,degrees from straight down,turn` opens on a place.
  const at = new URLSearchParams(location.search).get("at")?.split(",").map(Number);
  if (at?.every(Number.isFinite) && at.length > 1) map.show(at);
  status.hidden = true;
  reset.hidden = false;
  reset.onclick = () => {
    map.reset();
  };
}

startPage(openStorage());
open().catch(() => {
  failed();
  // After a deploy an open page's files are gone: a reload gets the new ones.
  void recoverPage(false);
});
