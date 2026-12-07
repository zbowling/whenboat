// Study C, "Little voyage": checks the ambient motion's rules in a real browser.
// Run from web/:   node brand/studies/motion/check-c-wave-motion.mjs
//
// The spec asks for these on the web board; this checks the study models them:
// - the wave drifts toward the pier (rightward), about 3 pt/s, at 15 fps;
// - the Wave motion setting (Settings → Display), reached and changed by
//   keyboard, stops every ambient redraw (0 a second), is stored in this
//   browser, and leaves the minute-step glides running;
// - a prefers-reduced-motion change while the page is open stops it at once;
// - Timetable expired, Low Power Mode and an overdue engine update (2 s after
//   the answer's next change) settle it to 0 redraws;
// - the boarding sentence is real text outside the aria-hidden foot and not in
//   a live region; the foot has no focusable or progress semantics;
// - no sideways scroll at 390 px and 1440 px.
import { chromium } from "@playwright/test";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const url = pathToFileURL(join(here, "c-little-voyage.html")).href;
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1800, height: 1100 }, reducedMotion: "no-preference" });
const page = await context.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
const results = [];
const expect = (ok, what, detail = "") => results.push({ ok, what, detail });

const ready = async () => { await page.waitForFunction(() => window.studyReady === true); await page.waitForTimeout(2200); };
// Ambient-only redraws per second per visible phone, over `ms`.
const rate = async (ms = 2000) => {
  await page.evaluate(() => { window.study.counters.ambient = 0; window.study.counters.trans = 0; });
  await page.waitForTimeout(ms);
  return page.evaluate((ms) => {
    const n = window.study.phones.filter((p) => p.visible).length || 1;
    return { ambient: (window.study.counters.ambient * 1000) / ms / n, trans: window.study.counters.trans };
  }, ms);
};
// The x of the wave crest nearest the middle of WhenBoat light's panel.
const crestX = () => page.evaluate(() => {
  const d = window.study.phones[0].waveEl.getAttribute("d").slice(1).split("L").map((p) => p.split(" ").map(Number));
  let best = null;
  for (let i = 1; i < d.length - 1; i++) if (d[i][1] <= d[i - 1][1] && d[i][1] < d[i + 1][1] && d[i][0] > 60 && d[i][0] < 300) { best = d[i][0]; break; }
  return best;
});

await page.goto(url);
await page.evaluate(() => { try { localStorage.removeItem("whenboat.study-c.waveMotion"); } catch {} });
await page.reload();
await ready();

// Drift and frame rate.
{
  const r = await rate();
  expect(r.ambient >= 12 && r.ambient <= 16.5, "ambient redraws at about 15 fps", `${r.ambient.toFixed(1)} per second per phone`);
  const a = await crestX();
  await page.waitForTimeout(1000);
  const b = await crestX();
  const v = b - a;
  expect(v > 1.5 && v < 5, "the wave drifts toward the pier (rightward), about 3 pt/s", `crest moved ${v.toFixed(1)} pt in 1 s, sampled every 2 pt`);
}

// Wave motion off, by keyboard, through the settings dialog.
{
  await page.locator(".phone .gear").first().focus();
  await page.keyboard.press("Enter");
  const open = await page.evaluate(() => document.getElementById("settings").open);
  expect(open, "Settings opens from the gear with Enter");
  const focused = await page.evaluate(() => document.activeElement?.id);
  if (focused !== "s-wave") await page.locator("#s-wave").focus();
  await page.keyboard.press("Space");
  await page.keyboard.press("Escape");
  const st = await page.evaluate(() => ({ on: window.study.waveMotion, stored: localStorage.getItem("whenboat.study-c.waveMotion"), back: document.activeElement?.classList.contains("gear") }));
  expect(!st.on && st.stored === "0", "Space on the Wave motion checkbox turns it off and stores it", JSON.stringify(st));
  expect(st.back, "focus returns to the gear when the dialog closes");
  await page.waitForTimeout(300);
  const r = await rate();
  expect(r.ambient === 0, "Wave motion off: 0 ambient redraws", `${r.ambient}`);
  await page.evaluate(() => window.study.jump("soon"));
  const g = await rate(2500);
  expect(g.ambient === 0 && g.trans > 0, "Wave motion off: minute-step glides still run", JSON.stringify(g));
  await page.reload();
  await ready();
  const r2 = await rate();
  expect(r2.ambient === 0, "Wave motion stays off after a reload (stored in this browser)", `${r2.ambient}`);
  await page.click("#wm");
  await page.waitForTimeout(1500);
  const r3 = await rate();
  expect(r3.ambient > 10, "turned back on, it runs again", `${r3.ambient.toFixed(1)}`);
}

// Reduce Motion changes while the page is open.
{
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.waitForTimeout(100);
  const r = await rate(1500);
  expect(r.ambient === 0, "prefers-reduced-motion: reduce, changed while open, stops it at once", `${r.ambient}`);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.waitForTimeout(1500);
  const r2 = await rate(1500);
  expect(r2.ambient > 10, "and it resumes when the setting goes back", `${r2.ambient.toFixed(1)}`);
}

// Settles: expired, Low Power, an overdue engine update.
{
  await page.evaluate(() => window.study.jump("expired"));
  await page.waitForTimeout(1600);
  expect((await rate(1500)).ambient === 0, "Timetable expired: settled to 0 redraws");
  await page.evaluate(() => window.study.jump("soon"));
  await page.waitForTimeout(1800);
  await page.click("#lp");
  await page.waitForTimeout(1600);
  expect((await rate(1500)).ambient === 0, "Low Power Mode: settled to 0 redraws");
  await page.click("#lp");
  await page.waitForTimeout(1500);
  await page.click("#stall");
  await page.click("#play");
  await page.waitForTimeout(2600);   // at 60×: the answer's next change passes within a second, plus the 2 s grace and the 1.2 s settle
  const s = await page.evaluate(() => ({ valid: window.study.phones[0].answerValid(), shown: window.study.phones[0].ans.headline, t: window.study.t }));
  const r = await rate(1000);
  await page.click("#play");
  expect(!s.valid && r.ambient === 0, "an overdue engine update: the ambient settles instead of claiming the stale number is current", JSON.stringify({ ...s, ambient: r.ambient }));
  await page.click("#stall");
  await page.waitForTimeout(1600);
  expect((await rate(1000)).ambient > 10, "the update arrives: it re-evaluates and resumes");
}

// The boarding sentence and the foot's semantics.
{
  await page.evaluate(() => window.study.jump("boarding"));
  await page.waitForTimeout(5000);
  const a = await page.evaluate(() => {
    const p = window.study.phones[0];
    const li = [...p.textEl.querySelectorAll("li.vh")].find((x) => x.textContent === "The 5:20 PM ferry is likely boarding.");
    const foot = p.footEl;
    return {
      sentence: !!li, hidden: !!li?.closest("[aria-hidden='true']"), live: !!li?.closest("[aria-live]:not([aria-live='off'])"),
      label: p.labelEl.textContent, footHidden: foot.getAttribute("aria-hidden") === "true",
      focusable: foot.querySelectorAll("a, button, input, [tabindex], [role=progressbar], progress, meter").length,
      spoken: p.ans.spoken.includes("likely"),
    };
  });
  expect(a.sentence && !a.hidden && !a.live, "the boarding sentence is real text outside the hidden foot, not in a live region", JSON.stringify(a));
  expect(a.label === "5:20 likely boarding" && a.footHidden && a.focusable === 0, "the visible label names the sailing; the foot is hidden, with no focusable or progress semantics");
  expect(!a.spoken, "answer.spoken (Siri, the menu bar) doesn't carry it");
}

// No sideways scroll.
for (const w of [390, 1440]) {
  await page.setViewportSize({ width: w, height: 900 });
  await page.waitForTimeout(400);
  const sw = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(sw <= w, `no sideways scroll at ${w} px`, `scrollWidth ${sw}`);
}

await browser.close();
for (const r of results) console.log(`${r.ok ? "ok  " : "FAIL"} ${r.what}${r.detail ? ` (${r.detail})` : ""}`);
if (errors.length) console.log(`page errors:\n${errors.join("\n")}`);
if (errors.length || results.some((r) => !r.ok)) process.exit(1);
