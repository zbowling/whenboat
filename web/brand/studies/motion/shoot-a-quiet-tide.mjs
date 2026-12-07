// Renders motion study A, "Quiet tide" (round 2), to PNGs and checks its motion
// and accessibility rules. Run from web/:
//   node brand/studies/motion/build-a-quiet-tide.mjs   (refresh the engine data first, if the engine changed)
//   node brand/studies/motion/shoot-a-quiet-tide.mjs
// Same setup as ../shoot-file.mjs (Chromium, 1800 × 1100, 2x), but the page is
// interactive, so each key frame is posed through window.study.keyframe(name):
// the animation clock is frozen, the ambient is at phase 0 (as screenshot tests
// will be; it is also the Reduce Motion pose), and transitions are caught at a
// fixed instant.
// Writes ../../../../docs/design/studies/motion/a-*.png (see FRAMES), plus
// a-ambient-cycle.png (the WhenBoat light foot at six real-time seconds) and
// a-all.png (a contact sheet of everything).
// Checks (the script exits 1 if one fails): no page errors; the ambient redraws
// at about 15 fps; nothing redraws with Wave motion off, with Reduce Motion,
// with the foot scrolled off screen, or once the answer isn't current; the
// panel's accessible text carries the boarding sentence, before the zone note;
// no sideways scroll at a 390 px viewport.
import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const outDir = resolve(here, "../../../../docs/design/studies/motion");
mkdirSync(outDir, { recursive: true });
const url = pathToFileURL(join(here, "a-quiet-tide.html")).href;

const FRAMES = [
  ["far-away", "far"],
  ["leave-soon", "soon"],
  ["leave-now", "now"],
  ["missed-next", "pastleave"],
  ["boarding", "boarding"],
  ["departing", "departing"],
  ["last-boat", "lastboat"],
  ["no-more-boats", "nomore"],
  ["expired-still", "expired"],
  ["close-boats", "close"],
  ["long-drive", "long"],
  ["short-walk", "short"],
  ["zone-note", "zone"],
  ["narrow-320", "narrow"],
  ["popover-340", "popover"],
  ["access", "access"],
];
const AMBIENT_SECONDS = [0, 10, 20, 30, 40, 50];

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1800, height: 1100 }, deviceScaleFactor: 2 });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
await page.goto(url);
await page.waitForFunction(() => window.study?.ready);
await page.evaluate(() => document.fonts.ready);

// ---- Checks (live, before posing anything) ----
const checks = [];
const check = (name, ok, detail) => { checks.push({ name, ok, detail }); console.log(`${ok ? "ok  " : "FAIL"} ${name}: ${detail}`); };
const wait = (ms) => page.waitForTimeout(ms);
const renders = async (ms) => {
  const r0 = await page.evaluate(() => window.study.renders);
  const m0 = await page.evaluate(() => {
    window.__muts = 0;
    window.__mo?.disconnect();
    window.__mo = new MutationObserver((l) => (window.__muts += l.length));
    for (const f of document.querySelectorAll("figure:not([hidden]) .foot")) window.__mo.observe(f, { attributes: true, subtree: true });
    return 0;
  });
  await wait(ms);
  const r1 = await page.evaluate(() => window.study.renders);
  const muts = await page.evaluate(() => window.__muts);
  return { fps: ((r1 - r0) * 1000) / ms, muts: muts - m0 };
};
await wait(2500); // the cold launch settles
await page.evaluate(() => window.study.jump("soon"));
const footInView = async () => {
  await page.evaluate(() => document.querySelector(".phone.wb.light .foot").scrollIntoView({ block: "center" }));
  await wait(1600);                            // the resume (1.2 s) finishes
};
await footInView();
{
  const r = await renders(3000);
  check("ambient frame rate", r.fps > 11 && r.fps < 17, `${r.fps.toFixed(1)} redraws/s (target 15)`);
}
await page.locator("#motion").uncheck();
await footInView();
await wait(300);
{
  const r = await renders(2000);
  check("Wave motion off: no ambient redraws", r.fps === 0 && r.muts === 0, `${r.fps} redraws/s, ${r.muts} foot mutations in 2 s`);
}
await page.locator("#motion").check();
await page.locator("#reduce").check();
await footInView();
{
  const r = await renders(2000);
  check("Reduce Motion: no redraws", r.fps === 0 && r.muts === 0, `${r.fps} redraws/s, ${r.muts} foot mutations in 2 s`);
}
await page.locator("#reduce").uncheck();
await footInView();
{
  const r = await renders(1000);
  check("ambient resumes with the foot in view", r.fps > 11, `${r.fps.toFixed(1)} redraws/s`);
}
{
  const y = await page.evaluate(() => {
    const f = document.querySelector(".phone.wb.light .foot").getBoundingClientRect();
    return window.scrollY + f.bottom + 40;     // the panel's top can stay in view; the foot can't
  });
  await page.evaluate((y) => window.scrollTo(0, y), y);
  await wait(1600);                            // the settle (1.2 s) finishes
  const r = await renders(2000);
  check("foot off screen: no redraws", r.fps === 0 && r.muts === 0, `${r.fps} redraws/s, ${r.muts} foot mutations in 2 s`);
  await page.evaluate(() => window.scrollTo(0, 0));
  await wait(400);
}
await page.evaluate(() => window.study.jump("expired"));
await footInView();
{
  const r = await renders(2000);
  check("Timetable expired: settled still", r.fps === 0 && r.muts === 0, `${r.fps} redraws/s, ${r.muts} foot mutations in 2 s`);
}

// ---- Key frames ----
const shots = [];
for (const [file, key] of FRAMES) {
  await page.evaluate((k) => window.study.keyframe(k), key);
  const buf = await page.locator("#stage").screenshot({ path: join(outDir, `a-${file}.png`) });
  const meta = await page.evaluate((k) => window.study.keys[k], key);
  shots.push({ file: `a-${file}.png`, buf, label: meta.label, what: meta.what });
  console.log("wrote", `a-${file}.png`);
  if (key === "boarding") {
    const aria = await page.locator(".phone.wb.light .answer").ariaSnapshot();
    check("boarding: accessible text has the sentence", aria.includes("The 5:20 PM ferry is likely boarding.") && !aria.includes("5:20 likely boarding"),
      aria.replace(/\s+/g, " ").slice(0, 400));
    const ws = await page.locator(".phone.ws.dark .answer").ariaSnapshot();
    check("Woodstock: no boarding sentence (question 4)", !/likely boarding/.test(ws), ws.replace(/\s+/g, " ").slice(0, 200));
  }
  if (key === "zone") {
    const aria = await page.locator(".phone.wb.light .answer").ariaSnapshot();
    check("zone note: sentence before it", aria.includes("The 5:20 PM ferry is likely boarding. Times in Pacific Time."), aria.replace(/\s+/g, " ").slice(0, 400));
  }
  if (key === "lastboat") {
    const t = await page.evaluate(() => document.querySelector(".phone.wb.light figcaption, .phone.wb.light")?.closest("figure").querySelector(".track").textContent);
    check("last boat in port stays, unlabelled", /8:10 pastLeave: at the dock/.test(t) && !(await page.locator(".phone.wb.light .answer").ariaSnapshot()).includes("likely boarding"), t);
  }
  if (key === "nomore") {
    const t = await page.evaluate(() => document.querySelector(".phone.wb.light").closest("figure").querySelector(".track").textContent);
    check("no more boats: no boat on today's water", /no boat today/.test(t), t);
  }
}

// ---- The ambient cycle: "Leave soon", WhenBoat light, the foot at six real-time seconds. ----
await page.evaluate(() => window.study.keyframe("soon"));
// Page coordinates (a full-page clip), whatever the scroll position.
const pageBox = (sel) => page.evaluate((sel) => { const r = document.querySelector(sel).getBoundingClientRect(); return { x: r.x + scrollX, y: r.y + scrollY, width: r.width, height: r.height }; }, sel);
const foot = await pageBox(".phone.wb.light .foot");
const panel = await pageBox(".phone.wb.light .answer");
const strip = [];
for (const t of AMBIENT_SECONDS) {
  await page.evaluate((t) => window.study.ambientAt(t), t);
  strip.push({ t, buf: await page.screenshot({ fullPage: true, clip: { x: panel.x, y: foot.y - 18, width: panel.width, height: foot.height + 22 } }) });
}

// ---- No sideways scroll on a phone-width viewport. ----
{
  const narrow = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
  await narrow.goto(url);
  await narrow.waitForFunction(() => window.study?.ready);
  await narrow.waitForTimeout(400);
  const sw = await narrow.evaluate(() => document.documentElement.scrollWidth);
  check("390 px viewport: no sideways scroll", sw <= 390, `scrollWidth ${sw}`);
  await narrow.close();
}

// ---- Contact sheet (and the ambient strip on its own). ----
const b64 = (b) => `data:image/png;base64,${b.toString("base64")}`;
const sheet = await browser.newPage({ viewport: { width: 1320, height: 900 }, deviceScaleFactor: 1 });
const css = `body{margin:0;padding:28px;background:#9aa4b2;color:#fff;font-family:"Helvetica Neue",Helvetica,Arial,sans-serif}
  h1{margin:0 0 4px;font-size:24px} p.sub{margin:0 0 18px;font-size:13px;max-width:1220px;line-height:1.4}
  .grid{display:grid;grid-template-columns:1fr 1fr;gap:22px 24px;align-items:start} figure{margin:0} img{max-width:100%;display:block}
  figcaption{font-size:12px;margin-top:6px;line-height:1.35} figcaption b{font-size:13px}
  .amb{display:grid;grid-template-columns:repeat(3,1fr);gap:10px 14px;margin-top:8px} .amb img{border-radius:10px;width:100%}
  h2{font-size:16px;margin:26px 0 2px}`;
const ambHtml = `<h2>The ambient cycle: "the clock is running"</h2>
  <p class="sub">WhenBoat light, Leave in 12 min. The wave drifts toward the dock (→), one wavelength per 60 s, like a swell rolling into the harbor,
  and the boat rides it with a ±1.5 pt bob every 6 s, in real time. Nothing here is spoken or carries meaning. With Reduce Motion or the Wave
  motion switch off it is the t = 0 pose, and when the answer isn't current it settles still.</p>
  <div class="amb">${strip.map((s) => `<figure><img src="${b64(s.buf)}"><figcaption>t = ${s.t} s</figcaption></figure>`).join("")}</div>`;
await sheet.setContent(`<style>${css}</style>
  <h1>A · Quiet tide, round 2: key frames</h1>
  <p class="sub">Motion study A (DRAFT, not built). Most frames: WhenBoat light and dark (Mon Dec 7, the 5:20, walk 15 + 5), Woodstock light and
  Harbor night (Tue Dec 8 at the same clock time, the real shuttle timetable, 8 + 2). The WhenBoat-only frames show other scenarios. Words are the
  engine's; the track, <q>5:20 likely boarding</q> and the spoken sentence are proposed (spec-draft.md, as revised on the study page).
  Every frame is at ambient phase 0, which is also its Reduce Motion still.</p>
  <div class="grid">${shots.map((s) => `<figure><img src="${b64(s.buf)}"><figcaption><b>${s.label}</b> · ${s.what}</figcaption></figure>`).join("")}</div>
  ${ambHtml}`);
await sheet.evaluate(() => Promise.all([...document.images].map((i) => i.decode())));
await sheet.screenshot({ path: join(outDir, "a-all.png"), fullPage: true });
console.log("wrote a-all.png");

const ambPage = await browser.newPage({ viewport: { width: 1320, height: 100 }, deviceScaleFactor: 2 });
await ambPage.setContent(`<style>${css}</style>${ambHtml}`);
await ambPage.evaluate(() => Promise.all([...document.images].map((i) => i.decode())));
await ambPage.screenshot({ path: join(outDir, "a-ambient-cycle.png"), fullPage: true });
console.log("wrote a-ambient-cycle.png");

await browser.close();
if (errors.length) console.error("page errors:\n  " + errors.join("\n  "));
const failed = checks.filter((c) => !c.ok);
console.log(`checks: ${checks.length - failed.length}/${checks.length} passed`);
if (errors.length || failed.length) process.exit(1);
console.log("all images in", outDir);
