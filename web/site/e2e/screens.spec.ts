// The home page's pictures: real screenshots of the built apps (imported from
// docs/screenshots/, some cut at build time by site/scripts/crops.mjs, all
// through Astro's image pipeline). The apps' screens sit inside drawn
// devices (the Mac's window under a drawn menu bar); the widgets and the
// Live Activity sit on the page as themselves.
// Every picture loads, is served from this origin in a modern format at a
// set size, says what it shows, and there is no design history: no /design
// page, no "early design" picture.
import { expect, test } from "@playwright/test";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { openSite } from "./support";

const SHOTS = new URL("../../../docs/screenshots/", import.meta.url);
/** The screenshots on the page: every picture in a figure (the store badges and Woodstock's icon aren't). */
const SHOT = "main figure img";

/**
 * The screenshots the page is built from, pinned. Each alt text and caption
 * on the page (site/i18n/strings/*.ts) states what its picture shows, and
 * crops.mjs cuts some of them at fixed rectangles. A recapture changes the
 * file under them, so this fails until someone has looked at the new
 * picture, re-checked its alt text, caption and crop, and updated the hash.
 */
const SOURCES: Record<string, string> = {
  "ios/widget-small-render.png": "f203c5d4a2d434b98d2514a8998511b74a9abdb28cda80a334386798aa0b77ca",
  "ios/widget-small-dark-render.png": "67e38a0ba9bd3df6751d222d9da9fc5d8108fa63af9089e6402062b36b3ce652",
  "ios/live-activity-lock-screen.png": "3595cb4743f668bf923bcdd9c1169e86fac9f93d220fdf7e9aee2e3b72dbcf1f",
  "android/main-dark.png": "bafc12d54d975cdb43ec4de7ac9fcae285a82b26ffd5ad1252d30df7766a0615",
  "ipad/main-light.png": "7d21331bbc237a83bd14822f3dea553eb39f9c39594f1df2603061dc78f77f9d",
  "ipad/main-dark.png": "847ba59707a116ecc4cfec9a9d75f46040fc80c5f026d267b825f4e3f152a803",
  "watch/app.png": "bbc4385be9582f651d6a3e63b0c3b44bf316131948f18d482bd689980a930c34",
  "ios/reminder-3-armed.png": "094583ead362c66b00cbbd263995d3963ee3d3234f8c5f00676cdf31153d22f9",
  "woodstock/ios/main-dark.png": "1937f1aeaa384b138837ab663d51cf51bda949a25d8c1dfe3c2eff0613d8e7dc",
  // The capture (2026-12-06), cropped to the window: its alt text states the time and the rows.
  "mac/menu-bar-popover.png": "dc8852b67054f96074f34a2b955558ef9ab342b5430b6b9601ddb25da6a87e5f",
  "woodstock/android/main-dark.png": "04190fe3620a5b24f2bf0a419ef5e25fb88ab00b937d50180bcaf7316410bc5b",
  // The board's own screenshots project writes these two (web/e2e): a board change can move them.
  "web/desktop-light.png": "58b48a7f6465005f6c358143f1fc7ace8d5ae434af407a0bb5ba54057c5edf35",
  "web/desktop-dark.png": "9648fd70aecc0de9667fe49a1caf55d39b242396c49841562c55f189c0cdd798",
};

test("the screenshots under the page are the ones its words describe", () => {
  for (const [path, sha] of Object.entries(SOURCES)) {
    const got = createHash("sha256")
      .update(readFileSync(new URL(path, SHOTS)))
      .digest("hex");
    expect(
      got,
      `docs/screenshots/${path} changed: check the new picture against its alt text and caption in ` +
        "site/i18n/strings/*.ts (and its rectangle in site/scripts/crops.mjs), then update its hash here",
    ).toBe(sha);
  }
});

test("every picture loads, from this origin, sized and lazy, in a drawn device or as a widget, with a caption", async ({
  page,
  baseURL,
}) => {
  await openSite(page);
  const imgs = await page.locator(SHOT).all();
  // Two widgets and the Live Activity; Android, iPad and the watch; the Mac; the web board;
  // Woodstock on iPhone and Android; the alert.
  expect(imgs.length).toBe(11);
  for (const img of imgs) {
    const alt = (await img.getAttribute("alt")) ?? "";
    await img.scrollIntoViewIfNeeded();
    await expect
      .poll(() => img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0), { message: alt })
      .toBe(true);
    const src = await img.evaluate((el: HTMLImageElement) => el.currentSrc);
    expect(new URL(src).origin, alt).toBe(new URL(baseURL ?? "").origin);
    expect(src, alt).toMatch(/\/_astro\/[^/]+\.(avif|webp)$/);
    await expect(img, alt).toHaveAttribute("loading", "lazy");
    await expect(img, alt).toHaveAttribute("width", /^\d+$/);
    await expect(img, alt).toHaveAttribute("height", /^\d+$/);
    // A drawn device's screen, or the widgets figure (widgets live outside the app), then a caption.
    expect(await img.evaluate((el) => !!el.closest(".device .frame .screen, figure.widgets")), alt).toBe(true);
    const caption = await img.evaluate((el) => el.closest("figure")?.querySelector("figcaption")?.textContent.trim());
    expect(caption?.length ?? 0, alt).toBeGreaterThan(10);
  }
  // Only the widgets and the Live Activity are outside a device.
  await expect(page.locator("figure.widgets img")).toHaveCount(3);
});

test("each picture's alt text says what the screen shows", async ({ page }) => {
  await openSite(page);
  const alts = await page.locator(SHOT).evaluateAll((els) => els.map((e) => e.getAttribute("alt") ?? ""));
  for (const alt of alts) {
    // A sentence about the screen, not a file name or a placeholder.
    expect(alt.length, alt).toBeGreaterThan(40);
    expect(alt, alt).not.toMatch(/\.(png|jpe?g|webp|avif)|screenshot|image of|picture of/i);
    // Every screen shown is an answer or an alert: it names a time.
    expect(alt, alt).toMatch(/\d{1,2}:\d{2}/);
  }
  expect(new Set(alts).size).toBe(alts.length);
  // Synthetic data is labelled, and the alt text says so too. Woodstock's
  // iPhone shot and the Mac's are on the real bundled timetable, and say nothing of a demo.
  const real = (a: string) => a.startsWith("Woodstock by WhenBoat on iPhone") || a.includes("Mac menu bar");
  expect(alts.filter(real)).toHaveLength(2);
  for (const alt of alts)
    if (real(alt)) expect(alt, alt).not.toMatch(/demo/i);
    else expect(alt, alt).toContain("Demo timetable");
  // The alert sheet shows no marker of its own, so its caption says it.
  const horn = page.locator("section[aria-labelledby=horn-h] figcaption");
  await expect(horn).toHaveText(/demo timetable/);
  // Nor do the web board's and Woodstock's Android captures, whose marker is below what's shown.
  await expect(page.getByTestId("web").locator("figcaption")).toHaveText(/demo timetable/);
  await expect(page.locator("#woodstock figcaption").last()).toHaveText(/demo timetable/);
});

test("a dark-mode visitor gets the iPad's dark capture; light gets light", async ({ page }) => {
  const tablet = page.locator(".device.tablet img");
  for (const scheme of ["dark", "light"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await openSite(page);
    await tablet.scrollIntoViewIfNeeded();
    await expect.poll(() => tablet.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0)).toBe(true);
    expect(await tablet.evaluate((el: HTMLImageElement) => el.currentSrc), scheme).toMatch(
      new RegExp(`/_astro/ipad-${scheme}\\.`),
    );
  }
});

test("the crops carry only the app's pixels", async () => {
  const crops = new URL("../assets/crops/", import.meta.url);
  // The Live Activity: cut from its Lock Screen shot, corners transparent, so no wallpaper ships.
  const la = await sharp(fileURLToPath(new URL("live-activity.png", crops)))
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  expect([la.info.width, la.info.height]).toEqual([1118, 480]);
  const alpha = (x: number, y: number) => la.data[(y * la.info.width + x) * 4 + 3];
  for (const [x, y] of [
    [0, 0],
    [la.info.width - 1, 0],
    [0, la.info.height - 1],
    [la.info.width - 1, la.info.height - 1],
  ] as const)
    expect(alpha(x, y), `corner ${x},${y}`).toBe(0);
  expect(alpha(559, 240)).toBe(255);
  // The iPad shots stop above iPadOS's resize handle; the watch above its cut-off wave.
  for (const name of ["ipad-light.png", "ipad-dark.png"])
    expect((await sharp(fileURLToPath(new URL(name, crops))).metadata()).height, name).toBe(2608);
  expect((await sharp(fileURLToPath(new URL("watch.png", crops))).metadata()).height).toBe(478);
});

test("the screenshots are the chosen design, with no design history", async ({ page, request }) => {
  await openSite(page);
  const srcs = await page
    .locator("main picture source, main img")
    .evaluateAll((els) => els.map((e) => e.getAttribute("srcset") ?? e.getAttribute("src") ?? ""));
  for (const s of srcs) expect(s).not.toMatch(/early-design|studies|calm-|harbor-night/i);
  await expect(page.getByText(/early design/i)).toHaveCount(0);
  await expect(page.locator("a[href*='design']")).toHaveCount(0);
  for (const path of ["/design", "/designs", "/design-study"]) {
    const res = await request.get(path, { maxRedirects: 0 });
    expect(res.status(), path).toBe(404);
  }
  // Woodstock is shown as built, in its own phone.
  const wood = page.locator("#woodstock figure");
  await expect(wood.locator(".device.phone img").first()).toHaveAttribute("alt", /^Woodstock by WhenBoat on iPhone/);
  await expect(wood.locator(".device.phone img").last()).toHaveAttribute("alt", /^Woodstock by WhenBoat on Android/);
  await expect(wood.locator("figcaption")).toHaveText([
    "Woodstock by WhenBoat on iPhone.",
    "Woodstock by WhenBoat on Android, on the demo timetable.",
  ]);
});

test("the drawn devices carry no product imagery: every device is CSS, every picture a WhenBoat screen", async ({
  page,
}) => {
  await openSite(page);
  const devices = page.locator(".device");
  // The live clock's phone; Android, iPad, the watch, the Mac and the web in "Wherever you glance";
  // Woodstock on iPhone and Android; the alert.
  await expect(devices).toHaveCount(9);
  await expect(page.locator(".device.phone")).toHaveCount(5);
  await expect(page.locator(".device.browser")).toHaveCount(1);
  await expect(page.locator(".device.tablet")).toHaveCount(1);
  await expect(page.locator(".device.watch")).toHaveCount(1);
  await expect(page.locator(".device.menubar")).toHaveCount(1);
  // Frames are drawn: no background images, no SVG or picture of a device.
  for (const frame of await page.locator(".device .frame").all())
    expect(await frame.evaluate((el) => getComputedStyle(el).backgroundImage)).toBe("none");
  await expect(page.locator(".device .frame > img, .device .frame > svg")).toHaveCount(0);
  // Captions lead with their platform, then a space: copied text never runs "AndroidThe…" together.
  for (const caption of await page.locator("figure figcaption:has(b)").all()) {
    const [lead, text] = await caption.evaluate((el) => [
      el.querySelector("b")?.textContent ?? "",
      el.textContent.replace(/\s+/g, " ").trim(),
    ]);
    expect(text.startsWith(`${lead} `), text).toBe(true);
  }
});

test("the Mac's window hangs under WhenBoat's own mark in a drawn menu bar, in light and dark", async ({ page }) => {
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await openSite(page);
    const mac = page.getByTestId("mac");
    await mac.scrollIntoViewIfNeeded();
    const bar = mac.locator(".device.menubar > .bar");
    // Drawn, and decoration only: the window's alt text says where it is. Nothing in it but the
    // site's mark (the same SVG as the header's) and a plain clock: no other icons, no images.
    await expect(bar).toHaveAttribute("aria-hidden", "true");
    await expect(bar.locator("img, picture")).toHaveCount(0);
    await expect(bar.locator("svg")).toHaveCount(1);
    expect(await bar.locator(".mark").innerHTML()).toBe(await page.locator("header .mark").innerHTML());
    await expect(bar.locator(".time")).toHaveText("Sun 12:35 PM");
    await expect(bar).toHaveText("Sun 12:35 PM");
    const look = await bar.evaluate((el) => {
      const probe = document.createElement("i");
      el.append(probe);
      const color = (v: string) => {
        probe.style.color = `var(${v})`;
        return getComputedStyle(probe).color;
      };
      const out = {
        bar: getComputedStyle(el).backgroundColor,
        device: color("--device"),
        ink: getComputedStyle(el).color,
        barInk: color("--bar-ink"),
        dash: getComputedStyle(el.querySelector(".mark svg path:last-child")!).fill,
        image: getComputedStyle(el).backgroundImage,
      };
      probe.remove();
      return out;
    });
    // The strip is the devices' color in both modes, its mark one color like a menu bar's icons.
    expect(look.bar, scheme).toBe(look.device);
    expect(look.ink, scheme).toBe(look.barInk);
    expect(look.dash, scheme).toBe(look.ink);
    expect(look.image, scheme).toBe("none");
    // The window hangs just under the bar, centred under the highlighted mark.
    const [b, extra, win] = await Promise.all([
      bar.boundingBox(),
      bar.locator(".extra").boundingBox(),
      mac.locator(".frame img").boundingBox(),
    ]);
    if (!b || !extra || !win) throw new Error("the Mac's figure isn't laid out");
    expect(win.y, scheme).toBeGreaterThan(b.y + b.height);
    expect(win.y - (b.y + b.height), scheme).toBeLessThan(12);
    expect(Math.abs(extra.x + extra.width / 2 - (win.x + win.width / 2)), scheme).toBeLessThan(2);
    // The clock is inside the strip, at its right-hand end.
    const time = await bar.locator(".time").boundingBox();
    expect(time && time.x + time.width <= b.x + b.width && time.x > extra.x + extra.width, scheme).toBe(true);
    await expect(mac.locator("figcaption")).toHaveText("On the Mac, in the menu bar.");
  }
});
