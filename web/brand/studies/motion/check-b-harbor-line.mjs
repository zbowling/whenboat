// Checks study B's motion budget, honesty and accessibility rules in headless
// Chromium (Playwright). Run from web/, after build-b-harbor-line.mjs:
//   node brand/studies/motion/check-b-harbor-line.mjs
// Each check prints PASS or FAIL; the script exits 1 on any failure.
import { chromium } from "@playwright/test";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const url = pathToFileURL(join(here, "b-harbor-line.html")).href;
const results = [];
const check = (name, ok, detail = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  (${detail})` : ""}`); };

const browser = await chromium.launch();
const errors = [];
const open = async (viewport = { width: 1800, height: 1100 }) => {
  const page = await browser.newPage({ viewport });
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(url);
  await page.waitForFunction(() => window.study?.ready === true);
  return page;
};
const inspect = (page, i = 0) => page.evaluate((n) => window.study.inspect(n), i);
const set = (page, o) => page.evaluate((x) => window.study.set(x), o);
const at = (page, h, m, s = 0, ms = 0) => page.evaluate(([a, b, c, d]) => window.study.at(a, b, c) + d, [h, m, s, ms]);
/** Redraws of panel i over `ms` of real time. */
const drawsOver = async (page, ms, i = 0) => {
  const a = (await inspect(page, i)).drawsTotal;
  await page.waitForTimeout(ms);
  const b = (await inspect(page, i)).drawsTotal;
  return b - a;
};

const showFoot = (page) => page.evaluate(() => document.querySelector("#stage .foot").scrollIntoView({ block: "center" }));

// 1. The ambient: rolls toward the dock, about one wavelength a minute, at most ~15 fps.
{
  const page = await open();
  await showFoot(page);
  await page.waitForTimeout(1800); // load-in and the 1.2 s resume
  const a = await inspect(page);
  const t0 = Date.now();
  await page.waitForTimeout(3000);
  const b = await inspect(page);
  const dt = (Date.now() - t0) / 1000;
  let d = b.phase - a.phase;
  if (d < -100) d += 200;
  const ptPerS = ((d / dt) * a.FW) / 390;
  check("wave drifts toward the dock (rightward)", d > 0 && /^translate\(\d/.test(b.waveTransform), `${ptPerS.toFixed(2)} pt/s, ${b.waveTransform}`);
  check("drift is one wavelength per 60 s", Math.abs(d / dt - 200 / 60) < 0.35, `${(d / dt).toFixed(2)} units/s, expect 3.33`);
  const n = await drawsOver(page, 2000);
  check("ambient redraws at most ~15 a second", n > 0 && n <= 32, `${n} in 2 s`);

  // 2. Wave motion off: the Reduce Motion pose for the ambient, and 0 redraws.
  await set(page, { wave: false });
  await page.waitForTimeout(300);
  const off = await inspect(page);
  const n2 = await drawsOver(page, 2000);
  check("Wave motion off gives 0 ambient redraws", n2 === 0, `${n2} in 2 s`);
  check("Wave motion off is phase 0 (the Reduce Motion pose)", off.phase === 0 && off.k === 0);
  await set(page, { wave: true });
  await page.waitForTimeout(1500);

  // 3. Low Power Mode pauses it.
  await set(page, { lowPower: true });
  await page.waitForTimeout(1500);
  const n3 = await drawsOver(page, 2000);
  check("Low Power Mode pauses the ambient", n3 === 0, `${n3} in 2 s`);
  await set(page, { lowPower: false });

  // 4. Expired: the water rests.
  await set(page, { scene: "expired" });
  await page.waitForTimeout(1600);
  const n4 = await drawsOver(page, 2000);
  check("Timetable expired: 0 redraws once settled", n4 === 0, `${n4} in 2 s`);
  await set(page, { scene: "evening" });
  await page.waitForTimeout(1600);

  // 5. Only while the foot itself is on screen.
  await page.evaluate(() => { const f = document.querySelector("#stage .foot"); window.scrollTo(0, f.getBoundingClientRect().bottom + window.scrollY + 40); });
  await page.waitForTimeout(1600);
  const vis = await inspect(page);
  const n5 = await drawsOver(page, 2000);
  check("foot scrolled off screen: 0 redraws", !vis.visible && n5 === 0, `visible=${vis.visible}, ${n5} in 2 s`);
  await showFoot(page);
  await page.waitForTimeout(1600);

  // 6. prefers-reduced-motion, followed while the page is open.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.waitForTimeout(300);
  const rm = await inspect(page);
  const n6 = await drawsOver(page, 2000);
  check("prefers-reduced-motion change stops it at once", rm.phase === 0 && n6 === 0, `${n6} in 2 s`);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.waitForTimeout(1800);
  check("and it resumes when the setting goes back", (await drawsOver(page, 1000)) > 0);

  // 7. Spoken text: the engine's summary plus the proposed sentence; nothing for Woodstock.
  await set(page, { scene: "evening", at: await at(page, 17, 17) });
  const wb = await inspect(page, 0);
  const ws = await inspect(page, 2);
  check("WhenBoat's accessible text has the boarding sentence", wb.sr.includes("The 5:20 PM ferry is likely boarding.") && wb.srHidden, wb.sr);
  check("the visible label names the sailing", wb.label === "5:20 likely boarding", String(wb.label));
  check("Woodstock: no boarding label or sentence (B pending), no 'usual'", ws.label === null && !ws.sr.includes("likely boarding") && !/usual/i.test(ws.sr), ws.sr);

  // 8. The lane is reserved: the foot doesn't move when boarding starts.
  await set(page, { at: await at(page, 17, 9, 59) });
  const before = await inspect(page);
  await set(page, { at: await at(page, 17, 10, 0) });
  const after = await inspect(page);
  check("foot margin and height constant across boarding start", before.footMargin === after.footMargin && before.footHeight === after.footHeight && before.label === null && after.label !== null, `${before.footMargin} → ${after.footMargin}`);

  // 9. In port: a rule-2 change never removes a boat that hasn't departed.
  const has = (s, hhmm) => s.boats.some((b) => b.id.includes(`:FX:${hhmm}:`));
  await set(page, { scene: "close", at: await at(page, 17, 14, 59) });
  await set(page, { at: await at(page, 17, 15, 0, 1) });
  const c1 = await inspect(page);
  check("close together, 5:15:00.001: the 5:20 stays, still labelled", has(c1, "1720") && has(c1, "1735") && c1.label === "5:20 likely boarding", JSON.stringify(c1.boats.map((b) => b.role)));
  await set(page, { scene: "lastboat", at: await at(page, 16, 59, 59) });
  await set(page, { at: await at(page, 17, 0, 1) });
  const l1 = await inspect(page);
  check("last boat, 5:00:01: the 5:20 stays in port; no tomorrow boat", has(l1, "1720") && l1.boats.length === 1 && l1.boats[0].role === "pastLeave");
  await set(page, { at: await at(page, 17, 12) });
  const l2 = await inspect(page);
  check("last boat, 5:12: at the pier, no label, nothing spoken", has(l2, "1720") && l2.label === null && !l2.sr.includes("likely boarding"));
  await set(page, { at: await at(page, 17, 22) });
  check("no more boats today: the dock and the wave only", (await inspect(page)).boats.length === 0);
  await set(page, { scene: "longtrip", at: await at(page, 16, 9, 59) });
  await set(page, { at: await at(page, 16, 10, 0, 1) });
  const t1 = await inspect(page);
  check("long trip, 4:10:00.001: the 4:35 stays mid-water", has(t1, "1635") && has(t1, "1720"));
  await page.close();
}

// 10. Narrow review screens: the page never scrolls sideways.
for (const width of [390, 1440]) {
  const page = await open({ width, height: 900 });
  const sw = await page.evaluate(() => document.documentElement.scrollWidth);
  check(`no sideways page scroll at ${width} px`, sw <= width, `scrollWidth ${sw}`);
  await page.close();
}

await browser.close();
check("no page errors", errors.length === 0, errors.join(" | "));
const failed = results.filter((r) => !r).length;
console.log(failed ? `${failed} failed` : "all passed");
process.exit(failed ? 1 : 0);
