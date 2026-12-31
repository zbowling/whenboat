// Hydrates the server-rendered LeaveClock. Bundled by Vite into /_astro/*.js
// and loaded from LeaveClock.astro's <script>: no client:* directive, because
// that would put an inline script and style in the page (CSP is 'self').
// Rules: docs/marketing/site.md, "The hero clock".
import { hydrateRoot } from "react-dom/client";
import { loadSnapshot } from "../../../src/lib/client/snapshot";
import { REGION, SNAPSHOT_URL, timetable, type ClockProps } from "../../lib/clock";
import { systemNow } from "../../lib/clock-provider";
import { LeaveClock } from "./LeaveClock";

/** The board's own loader: fetch + DecompressionStream("deflate-raw") + shape check. */
async function load() {
  const snapshot = await loadSnapshot(SNAPSHOT_URL, REGION);
  return snapshot ? timetable(snapshot) : null;
}

const root = document.getElementById("leave-clock");
const json = root?.dataset.props;
if (root && json) {
  const props = JSON.parse(json) as ClockProps;
  hydrateRoot(
    root,
    <LeaveClock
      {...props}
      load={load}
      read={systemNow}
      deviceTimeZone={Intl.DateTimeFormat().resolvedOptions().timeZone}
    />,
  );
}
