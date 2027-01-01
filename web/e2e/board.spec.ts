import { expect, test } from "@playwright/test";
import { addDays } from "../src/lib/engine/time";
import { ARRIVE_EARLY_0, detail, headline, next, openBoard, rowTexts } from "./support/board";
import { catalog, COMMUTE_PREFS, dayFile, manifest } from "./support/mock-data";

const LINK = "/?from=sf-ferry-building&to=alameda-seaplane";

test("the stops line up under each other, their labels only heard, with separate picker targets", async ({ page }) => {
  await openBoard(page, { prefs: COMMUTE_PREFS });
  await expect(page.locator("#to-name")).toHaveText("Alameda Seaplane");
  const [from, to] = await page.locator(".route .stop").evaluateAll((stops) =>
    stops.map((stop) => ({
      label: stop.querySelector("label")!.getBoundingClientRect(),
      name: stop.querySelector(".name")!.getBoundingClientRect(),
      picker: stop.querySelector("select")!.getBoundingClientRect(),
    })),
  );
  for (const { label, name, picker } of [from!, to!]) {
    expect(picker.height).toBeGreaterThanOrEqual(44);
    // FROM and TO are for screen readers: the dots show the direction.
    expect(label.width).toBeLessThanOrEqual(1);
    expect(name.width).toBeGreaterThan(44);
  }
  expect(from!.name.left).toBeCloseTo(to!.name.left, 0);
  expect(from!.picker.bottom).toBeLessThanOrEqual(to!.picker.top);
});

test("a migrated commute: the three levels of attention, with the rider's own minutes", async ({ page }) => {
  const { problems } = await openBoard(page, { prefs: COMMUTE_PREFS });
  await expect(headline(page)).toHaveText("Leave here in 12 min");
  await expect(detail(page)).toHaveText("Leave by 5:00 · 5:20 ferry");
  await expect(next(page)).toHaveText("Next option: leave 5:45");
  // Nothing picked and nothing located: no caption (commute-model.md, "Captions").
  await expect(page.locator("#caption-text")).toHaveText("");
  // Calm v3: the lead, the figure, the wave and the boat.
  await expect(page.locator("#headline .lead")).toHaveText("Leave here in");
  await expect(page.locator("#headline .figure")).toHaveText("12 min");
  await expect(page.locator(".route .stop").first().locator(".lbl")).toHaveText(/^from$/i, { useInnerText: true });
  await expect(page.locator('#answer .sea .t-boat[data-look="solid"]')).toBeVisible();
  await expect(page.locator("#remind-answer")).toHaveText("Remind me to leave");
  await expect(page.locator("#from-name")).toHaveText("San Francisco");
  await expect(page.locator("#to-name")).toHaveText("Alameda Seaplane");
  await expect(page.locator("#from option:checked")).toHaveText("San Francisco Ferry Building");
  await expect(page.locator("#to option:checked")).toHaveText("Alameda Seaplane Lagoon Ferry Terminal");
  expect(await rowTexts(page)).toEqual(["5:00 PM 5:20 PM 5:45 PM", "5:45 PM 6:05 PM 6:30 PM", "6:40 PM 7:00 PM 7:25 PM"]);
  await expect(page.locator("#rows tr.sel")).toHaveCount(1);
  // One footnote line, as in the design (the status line only when degraded).
  // The operator's words are the engine's: demo data reads "Demo timetable" alone, as in the apps,
  // and never credits an operator for times that aren't its own.
  await expect(page.locator("#foot-shown")).toHaveText("15 min to the terminal + 5 min early · Demo timetable");
  // Screen readers hear the engine's spoken plan, then the demo marker, as sentences.
  await expect(page.locator("#foot-heard")).toHaveText(
    "15 minutes to the terminal, plus 5 minutes early. Demo timetable",
  );
  await expect(page.locator("#net")).toHaveText("");
  await expect(page.locator("#foot")).not.toContainText("Timetable data");
  // The operator's attribution is in the site footer, worded once.
  await expect(page.locator(".site-foot #source")).toHaveText(
    "Timetable data from San Francisco Bay Ferry. Always check the operator for service notices.",
  );
  await expect(page.locator("#source a")).toHaveAttribute("href", "https://sanfranciscobayferry.com");
  // No internal version id anywhere a rider can see.
  await expect(page.locator("body")).not.toContainText("sb-fx-0001");
  expect(problems).toEqual([]);
});

test("domains: the board's legal and support links go to whenboat.com", async ({ page }) => {
  await openBoard(page, { prefs: COMMUTE_PREFS });
  const nav = page.getByRole("navigation", { name: "Site" });
  for (const p of ["privacy", "terms", "licenses", "support"])
    await expect(nav.getByRole("link", { name: new RegExp(`^${p}$`, "i") })).toHaveAttribute(
      "href",
      `https://whenboat.com/${p}`,
    );
  await expect(nav.getByRole("link", { name: "Get the apps" })).toHaveAttribute("href", "/apps");
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", "https://whenboat.app/");
  await page.locator("#open-settings").click();
  await expect(page.locator("#settings").getByRole("link", { name: "Privacy" })).toHaveAttribute(
    "href",
    "https://whenboat.com/privacy",
  );
  // This build's own copy of a legal page names whenboat.com as canonical.
  await page.goto("/privacy");
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", "https://whenboat.com/privacy");
});

test("/support quotes only what the board shows: the footnote's source, the version in Settings → About", async ({
  page,
}) => {
  await openBoard(page, { prefs: COMMUTE_PREFS });
  // A route without live updates: the footnote names the timetable, and no status line.
  await expect(page.locator("#assume")).toHaveText("15 min to the terminal + 5 min early · Demo timetable");
  await expect(page.locator("#net")).toHaveText("");
  await page.locator("#open-settings").click();
  const about = page.locator("#s-timetable");
  await expect(about).toHaveText("Timetable: Demo (synthetic) · version sb-fx-0001 · verified through Sun Feb 28");
  // Versions differ between builds; compare their shape.
  const version = (s: string) => s.replace(/sb-[\w-]+/g, "sb-…");
  const shown = version([await page.locator("#foot").innerText(), await about.innerText()].join("\n"));
  await page.keyboard.press("Escape");

  await page.goto("/support");
  const text = (await page.locator("main").innerText()).replace(/\s+/g, " ");
  const quoted = [...text.matchAll(/[“"]([^”"]+)[”"]/g)].map((m) => version(m[1]!));
  // "Timetable expired" is the engine's headline once the timetable runs out (data.spec.ts).
  // The operators' footnote words are the engine's (fixtures/operators, operatorLine): this
  // board's data is the demo's, so they show on real data (data.spec.ts, operators.spec.ts).
  const elsewhere = [
    "Timetable expired",
    "San Francisco Bay Ferry timetable",
    "Golden Gate Ferry timetable",
    "Angel Island Tiburon Ferry timetable",
    "Treasure Island Ferry timetable",
  ];
  expect(quoted.filter((q) => !shown.includes(q) && !elsewhere.includes(q))).toEqual([]);
  expect(quoted).toEqual(expect.arrayContaining(["version sb-…", "San Francisco Bay Ferry timetable"]));
  expect(text).toContain("in Settings, under About");
  expect(text).not.toContain("Timetable times only.");
});

test("a shared link says 'Leave by' with the default time to the terminal", async ({ page }) => {
  await openBoard(page, { path: LINK });
  // A new visitor: the default 10 minutes and the default 5 early. A link is a pick.
  await expect(headline(page)).toHaveText("Leave here in 17 min");
  await expect(detail(page)).toHaveText("Leave by 5:05 · 5:20 ferry");
  await expect(page.locator("#caption-text")).toBeEmpty();
  await expect(page.locator("#assume")).toHaveText("10 min to the terminal + 5 min early · Demo timetable");
});

test("recomputes only at minute boundaries and fades once when the sailing changes", async ({ page }) => {
  await openBoard(page, { prefs: COMMUTE_PREFS });
  await page.clock.runFor(1);
  await expect(headline(page)).toHaveText("Leave here in 11 min");
  await page.clock.runFor(59_000);
  await expect(headline(page)).toHaveText("Leave here in 11 min");
  await expect(page.locator("#answer")).not.toHaveClass(/fade/);
  await page.clock.runFor(1_000);
  await expect(headline(page)).toHaveText("Leave here in 10 min");
  // 17:00:00 is still "Leave now" for the 5:20; one millisecond later it's the 6:05.
  await page.clock.runFor(659_999); // 17:00:00.000
  await expect(headline(page)).toHaveText("Leave now");
  await page.clock.runFor(1);
  await expect(headline(page)).toHaveText("Leave here in 44 min");
  await expect(detail(page)).toHaveText("Leave by 5:45 · 6:05 ferry");
  await expect(page.locator("#notes")).toContainText("Past your usual leave time for the 5:20 ferry");
  await expect(page.locator("#answer")).toHaveClass(/fade/);
});

test("arrivals: each row says when it arrives, and the boat you're on stays until it does", async ({ page }) => {
  await openBoard(page, { prefs: COMMUTE_PREFS, at: "2026-12-07T17:19:00-08:00" });
  // Still in port: the 5:20 is `past leave time`, under its times.
  expect((await rowTexts(page))[0]).toBe("– 5:20 PM 5:45 PM past leave time");
  // Heard in the engine's spoken form, never the shown "5:45".
  const first = page.locator("#rows tr[data-sailing-row]").first();
  await expect(first.getByRole("button")).toHaveAccessibleName(
    "5:20 PM ferry, past leave time, arrives at 5:45 PM. Show this ferry",
  );
  // Gone from port: one quiet row above the next three, no button, until 5:45.
  await page.clock.runFor(61_000); // 17:20:01
  expect(await rowTexts(page)).toEqual(["– 5:20 PM 5:45 PM departed", "5:45 PM 6:05 PM 6:30 PM", "6:40 PM 7:00 PM 7:25 PM", "7:50 PM 8:10 PM 8:35 PM"]);
  const onBoard = page.locator("#rows tbody").first();
  await expect(onBoard.locator("tr").first()).toHaveClass(/off/);
  await expect(onBoard.getByRole("button")).toHaveCount(0);
  await expect(onBoard.getByRole("cell", { name: "arrives at 5:45 PM", exact: true })).toHaveCount(1);
  // Never in the answer: the panel is about the 6:05.
  await expect(page.locator("#answer")).not.toContainText("arrives");
  // The timetable lists every boat the rider could take with its arrival, and
  // the boat you're on with its own; an earlier departed boat just says `departed`.
  const todayRows = page.locator('#tt-days [data-date="2026-12-07"] tbody');
  const departedRows = todayRows.filter({ hasText: "departed" });
  const arrival = page.locator("td.a > [aria-hidden]", { hasText: /\d/ });
  await expect(departedRows.filter({ has: arrival })).toHaveCount(1);
  await expect(departedRows.filter({ has: arrival }).locator("td.t > [aria-hidden]")).toHaveText("5:20");
  await expect(departedRows.filter({ has: arrival }).locator("td.a > [aria-hidden]")).toHaveText("5:45");
  await expect(
    todayRows.filter({ has: page.getByRole("button", { name: /leave by 5:45 PM/ }) }).locator("td.a > [aria-hidden]"),
  ).toHaveText("6:30");
  await page.clock.runFor(1_498_999); // 17:44:59.999
  expect((await rowTexts(page))[0]).toBe("– 5:20 PM 5:45 PM departed");
  await page.clock.runFor(1); // 17:45:00.000: arrived, by the timetable
  expect(await rowTexts(page)).toEqual(["5:45 PM 6:05 PM 6:30 PM", "6:40 PM 7:00 PM 7:25 PM", "7:50 PM 8:10 PM 8:35 PM"]);
});

test("timetable: an empty date carries the engine's one line, with its day", async ({ page }) => {
  await openBoard(page, { path: LINK });
  // Tuesday Dec 8 has no service; every other date lists its boats.
  await expect(page.locator("#tt-days .tt-note")).toHaveText(["No boats tomorrow"]);
  await expect(page.locator('#tt-days [data-date="2026-12-08"] .tt-note')).toHaveText("No boats tomorrow");
});

test("after midnight the timetable lists last night's boat under Yesterday until it arrives", async ({ page }) => {
  // Every day with boats has one more, at 12:15 AM the next calendar day.
  const day = (date: string) => {
    const file = dayFile(date);
    const trip = file?.trips.find((t) => t.tripId === "A5");
    if (!file || !trip) return file;
    const at = (time: string) => `${addDays(date, 1)}T${time}:00-08:00`;
    const stops = trip.stops.map((s, i) => {
      const time = at(i === 0 ? "00:15" : "00:40");
      return { ...s, arrival: time, departure: time };
    });
    return { ...file, trips: [...file.trips, { ...trip, tripId: "N1", stops }] };
  };
  await openBoard(page, {
    path: LINK,
    prefs: ARRIVE_EARLY_0,
    at: "2026-12-10T00:02:00-08:00",
    mock: { world: { manifest: manifest(), catalog: catalog(), day } },
  });
  await expect(detail(page)).toHaveText("Leave by 12:05 · 12:15 ferry");
  const days = page.locator("#tt-days .tt-day");
  await expect(days).toHaveCount(9);
  await expect(days.locator(".tt-h").first()).toHaveText("Yesterday · Wed Dec 9");
  await expect(days.locator(".tt-h").nth(1)).toHaveText("Today · Thu Dec 10");
  // Only the boat still to leave, not the ones that left before midnight, and it says the day it leaves.
  const rows = days.first().locator("tr[data-sailing-row]");
  await expect(rows).toHaveCount(1);
  await expect(rows).toHaveClass("sel");
  await expect(rows.locator(".t > [aria-hidden]")).toHaveText("12:15");
  await expect(rows.locator(".t .sub")).toHaveText("today");
  await expect(rows.getByRole("button")).toHaveAccessibleName(
    "12:15 AM ferry, leave by 12:05 AM, arrives at 12:40 AM. Show this ferry",
  );
  // Tonight's 12:15 leaves tomorrow, as its section says.
  await expect(days.nth(1).locator("tr[data-sailing-row]").last().locator(".t .sub")).toHaveText("tomorrow");
  // The boat you're on stays until it arrives.
  await page.clock.runFor(14 * 60_000); // 00:16
  await expect(rows.locator(".a > [aria-hidden]")).toHaveText("12:40");
  await expect(days.first().locator("tr.words")).toContainText("departed");
  await page.clock.runFor(24 * 60_000); // 00:40
  await expect(days).toHaveCount(8);
  await expect(days.locator(".tt-h").first()).toHaveText("Today · Thu Dec 10");
});

test("per-pair date status: a pair with no trips says 'No boats today', never 'No more boats today'", async ({
  page,
}) => {
  // The region runs boats every day but Tuesday; none of them goes from Oakland to Alameda Seaplane.
  await openBoard(page, { path: "/?from=oakland&to=alameda-seaplane" });
  await expect(headline(page)).toHaveText("No boats today");
  await expect(detail(page)).toHaveText("No boats in the next 7 days");
  await expect(next(page)).toHaveText("");
  await expect(page.locator("#tt-days .tt-note")).toHaveText([
    "No boats today",
    "No boats tomorrow",
    "No boats on Wed",
    "No boats on Thu",
    "No boats on Fri",
    "No boats on Sat",
    "No boats on Sun",
    "No boats on Mon Dec 14",
  ]);
});

test("reduced motion: no fade animation", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openBoard(page, { prefs: COMMUTE_PREFS, at: "2026-12-07T16:59:59-08:00" });
  await page.clock.runFor(2_000);
  await expect(page.locator("#answer")).toHaveClass(/fade/);
  expect(await page.locator("#answer .answer-text").evaluate((el) => getComputedStyle(el).animationName)).toBe("none");
});

test("direction flip: a pick, no caption, and one more tap flips back", async ({ page }) => {
  await openBoard(page, { prefs: COMMUTE_PREFS });
  await page.locator("#flip").click();
  await expect(page.locator("#from-name")).toHaveText("Alameda Seaplane");
  await expect(page.locator("#caption-text")).toBeEmpty();
  await expect(headline(page)).toHaveText("No more boats today");
  // The migrated morning leg: 12 minutes typed for Alameda Seaplane, and the 5-minute buffer.
  await expect(detail(page)).toHaveText("Next: Wed 7:00 AM ferry · leave by 6:43 AM");
  await expect(next(page)).toHaveText("Last boat today was 7:00");
  await page.locator("#flip").click();
  await expect(page.locator("#caption-text")).toBeEmpty();
  await expect(page.locator("#from-name")).toHaveText("San Francisco");
  await expect(headline(page)).toHaveText("Leave here in 12 min");
});

test("a migrated commute late in the evening shows tomorrow's first trip, with no caption", async ({ page }) => {
  // After the last boat home (and 8 PM): the way out again (commute-model.md, "Without a located terminal").
  await openBoard(page, { prefs: COMMUTE_PREFS, at: "2026-12-07T23:00:00-08:00" });
  await expect(page.locator("#caption-text")).toHaveText("");
  await expect(page.locator("#from-name")).toHaveText("Alameda Seaplane");
});

test("direction flip on a shared link keeps the URL to from/to only", async ({ page }) => {
  await openBoard(page, { path: LINK });
  await page.locator("#flip").click();
  await expect(page.locator("#from-name")).toHaveText("Alameda Seaplane");
  const u = new URL(page.url());
  expect([...u.searchParams.keys()]).toEqual(["from", "to"]);
  expect(u.searchParams.get("from")).toBe("alameda-seaplane");
});

test("route pickers change the route and offer only direct destinations", async ({ page }) => {
  await openBoard(page, { path: LINK });
  await page.locator("#to").selectOption("oakland");
  await expect(page.locator("#to-name")).toHaveText("Oakland");
  await expect(detail(page)).toHaveText("Leave by 5:50 · 6:05 ferry · Gate\u00a0E"); // 10 + the default 5
  const toOptions = await page.locator("#to option:not([disabled])").allTextContents();
  expect(toOptions.sort()).toEqual([
    "Alameda Seaplane Lagoon Ferry Terminal",
    "Main Street Alameda Ferry Terminal",
    "Oakland Ferry Terminal",
  ]);
});

test("picking the trip's TO as FROM swaps the trip", async ({ page }) => {
  // Oakland's likely destination here is South San Francisco, so Main Street can only come from the trip.
  await openBoard(page, { path: "/?from=main-street-alameda&to=oakland" });
  await page.locator("#from").selectOption("oakland");
  await expect(page.locator("#from-name")).toHaveText("Oakland");
  await expect(page.locator("#to-name")).toHaveText("Main Street Alameda");
  await expect(page.locator("#from")).toHaveValue("oakland");
  await expect(page.locator("#to")).toHaveValue("main-street-alameda");
  const u = new URL(page.url());
  expect([u.searchParams.get("from"), u.searchParams.get("to")]).toEqual(["oakland", "main-street-alameda"]);
});

test("first paint has the route pickers in the static HTML", async ({ request }) => {
  const html = await (await request.get("/")).text();
  for (const name of [
    "San Francisco Ferry Building",
    "Alameda Seaplane Lagoon Ferry Terminal",
    "Vallejo Ferry Terminal",
    "Pier 41 Ferry Terminal",
  ])
    expect(html).toContain(`>${name}</option>`);
  expect(html).toContain("<noscript>");
  expect(html).not.toMatch(/<script(?![^>]*\bsrc=)[^>]*>/); // no inline scripts
  expect(html).not.toContain("<style");
});

test("without JavaScript: an explanation and each operator's official schedule link", async ({ page }) => {
  // Chromium's javaScriptEnabled:false still parses <noscript> as if scripting were on,
  // so render the page the way a no-JS browser parses it: no script loads (none is inline), noscript unwrapped.
  await page.route("**/*", (route) => (route.request().resourceType() === "script" ? route.abort() : route.fallback()));
  await page.route("**/", async (route) => {
    const res = await route.fetch();
    const html = (await res.text()).replace(/<\/?noscript>/g, "");
    await route.fulfill({ response: res, body: html });
  });
  await page.goto("/");
  await expect(page.getByText("The live board needs JavaScript.")).toBeVisible();
  // Every operator of the bundled timetable, each linked to its own site.
  const links = page.locator(".noscript a");
  await expect(links).toHaveText([
    "San Francisco Bay Ferry",
    "Golden Gate Ferry",
    "Angel Island Tiburon Ferry",
    "Treasure Island Ferry",
  ]);
  expect(await links.evaluateAll((as) => as.map((a) => a.getAttribute("href")))).toEqual([
    "https://sanfranciscobayferry.com",
    "https://www.goldengate.org/ferry/",
    "https://angelislandferry.com",
    "https://www.tisf.com/ferry",
  ]);
  for (const sel of ["#flip", "#open-settings", "#answer", ".route"]) await expect(page.locator(sel)).toBeHidden();
});

test("security headers and the 404 page are served", async ({ request }) => {
  const res = await request.get("/");
  const csp = res.headers()["content-security-policy"]!;
  expect(csp).toContain("script-src 'self'");
  expect(csp).toContain("connect-src 'self' https://api.whenboat.test");
  expect(csp).not.toContain("unsafe-inline");
  expect(res.headers()["referrer-policy"]).toBe("no-referrer");
  // Location for this origin only (the Settings switch asks); never `*`, never a frame.
  // whenboat.com keeps geolocation=() (site/e2e/csp.spec.ts).
  expect(res.headers()["permissions-policy"]).toMatch(/(^|, )geolocation=\(self\)(,|$)/);
  expect(res.headers()["permissions-policy"]).not.toContain("geolocation=*");
  expect(res.headers()["permissions-policy"]).toContain("camera=()");
  const missing = await request.get("/no-such-page", {
    headers: { "sec-fetch-mode": "navigate", accept: "text/html" },
  });
  expect(missing.status()).toBe(404);
  expect(await missing.text()).toContain("No boat at this pier");
});

test("realtime overlay: estimates and cancellations are words", async ({ page }) => {
  await openBoard(page, { prefs: COMMUTE_PREFS, mock: { realtime: "fixture" } });
  await expect(headline(page)).toHaveText("Leave here in 12 min");
  await expect(page.locator("#notes")).toContainText("Estimated 5:28 departure · still leave by 5:00");
  // The arrival stays the timetable's: a later estimate never moves it.
  expect(await rowTexts(page)).toEqual(["5:00 PM 5:20 PM est. 5:28 5:45 PM", "5:45 PM 6:05 PM 6:30 PM", "– 7:00 PM – cancelled"]);
  // Heard after the status, before the arrival.
  await expect(page.locator('#rows tr[data-sailing-row*=":A1:"]').getByRole("button")).toHaveAccessibleName(
    "5:20 PM ferry, leave by 5:00 PM, estimated 5:28 PM, arrives at 5:45 PM. Show this ferry",
  );
  // Fresh live updates need no status line.
  await expect(page.locator("#net")).toBeHidden();
});

test("a cancelled boat before the next one keeps its row until it was due to leave", async ({ page }) => {
  await openBoard(page, {
    prefs: COMMUTE_PREFS,
    mock: { realtime: "fixture", realtimeAt: "2026-12-07T16:48:00-08:00", a1: { cancelled: true } },
  });
  await expect(detail(page)).toHaveText("Leave by 5:45 · 6:05 ferry");
  const rows = ["– 5:20 PM – cancelled", "5:45 PM 6:05 PM 6:30 PM", "– 7:00 PM – cancelled"];
  expect(await rowTexts(page)).toEqual(rows);
  await expect(page.locator('#rows tr[data-sailing-row*=":A1:"]').getByRole("button")).toHaveCount(0);
  // A tapped boat changes the panel and not the list.
  await page.locator('#tt-days tr[data-sailing-row*=":2026-12-07:A5:"]').getByRole("button").click();
  await expect(detail(page)).toHaveText("Leave by 7:50 · 8:10 ferry");
  expect(await rowTexts(page)).toEqual(rows);
  await page.clock.runFor(32 * 60_000 + 1000); // 17:20:01
  expect((await rowTexts(page))[0]).toBe("5:45 PM 6:05 PM 6:30 PM");
});

test("a row with an estimate and no button is heard cell by cell, each once: the departure with its estimate, the arrival, the words", async ({
  page,
}) => {
  await openBoard(page, {
    prefs: COMMUTE_PREFS,
    at: "2026-12-07T17:29:00-08:00",
    mock: { realtime: "fixture", realtimeAt: "2026-12-07T17:28:00-08:00" },
  });
  const row = page.locator('#rows tr[data-sailing-row*=":A1:"]');
  await expect(row.getByRole("button")).toHaveCount(0);
  expect((await rowTexts(page))[0]).toBe("– 5:20 PM est. 5:28 5:45 PM departed");
  const cells = page.locator("#rows tbody").first().getByRole("cell");
  await expect(cells.filter({ hasText: "departed" })).toHaveCount(1);
  await expect(row.getByRole("cell", { name: /^5:20 PM\s*est\. 5:28$/ })).toHaveCount(1);
  await expect(row.getByRole("cell", { name: "arrives at 5:45 PM", exact: true })).toHaveCount(1);
});

test("delayed live updates get the one status line", async ({ page }) => {
  await openBoard(page, {
    prefs: COMMUTE_PREFS,
    mock: { realtime: "fixture", realtimeAt: "2026-12-07T16:30:00-08:00" },
  });
  await expect(headline(page)).toHaveText("Leave here in 12 min");
  await expect(page.locator("#net")).toHaveText("Live updates are delayed (last 4:30). Using the timetable.");
});

test("24-hour clock from the locale, and as a setting", async ({ browser }) => {
  const ctx = await browser.newContext({
    locale: "en-GB",
    timezoneId: "America/Los_Angeles",
    viewport: { width: 390, height: 844 },
  });
  const page = await ctx.newPage();
  await openBoard(page, { prefs: COMMUTE_PREFS });
  await expect(detail(page)).toHaveText("Leave by 17:00 · 17:20 ferry");
  await expect(next(page)).toHaveText("Next option: leave 17:45");
  expect((await rowTexts(page))[0]).toBe("17:00 17:20 17:45");
  await ctx.close();

  const page2 = await browser.newPage({ locale: "en-US", timezoneId: "America/Los_Angeles" });
  await openBoard(page2, { prefs: { ...COMMUTE_PREFS, clock: "h24" } });
  await expect(detail(page2)).toHaveText("Leave by 17:00 · 17:20 ferry");
  await page2.close();
});

test("a device in another zone sees operator time, labelled", async ({ browser }) => {
  const page = await browser.newPage({ locale: "en-US", timezoneId: "America/New_York" });
  await openBoard(page, { prefs: COMMUTE_PREFS });
  await expect(detail(page)).toHaveText("Leave by 5:00 · 5:20 ferry");
  await expect(page.locator("#notes")).toContainText("Times in Pacific Time");
  await page.close();
});
