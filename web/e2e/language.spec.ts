// The board's language (docs/localization.md, "App and page chrome"): the first
// supported language among the browser's, or Settings → Display → Language,
// kept in localStorage only and applied without a reload. The answer is the
// engine's own text in that language; advisory text stays verbatim.
import { expect, test } from "@playwright/test";
import { detail, headline, openBoard } from "./support/board";

const LINK = "/?from=sf-ferry-building&to=alameda-seaplane";

test("switching to Español in Settings translates the answer, the page and Settings at once", async ({ page }) => {
  const { problems, api } = await openBoard(page, { path: LINK });
  await expect(headline(page)).toHaveText("Leave here in 17 min");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  const before = api.urls.length;

  await page.locator("#open-settings").click();
  const settings = page.locator("#settings");
  const select = settings.getByLabel("Language");
  await expect(select).toHaveValue("auto");
  await expect(select.locator("option")).toHaveText([
    "Automatic (English)",
    "English",
    "Español",
    "繁體中文",
    "简体中文",
    "Tagalog",
    "Tiếng Việt",
  ]);
  await select.selectOption("es");

  // The dialog follows at once: no reload, the same dialog, its words in Spanish.
  await expect(settings).toBeVisible();
  await expect(settings.locator("#settings-title")).toHaveText("Ajustes");
  await expect(settings.getByLabel("Idioma")).toHaveValue("es");
  await expect(page.locator("html")).toHaveAttribute("lang", "es");
  await settings.getByRole("button", { name: "Listo" }).click();

  // The engine's answer in Spanish (`a las`, the hour's article), and the page's own words.
  await expect(headline(page)).toHaveText("Sal de aquí en 17 min");
  await expect(page.locator("#headline .lead")).toHaveText("Sal de aquí en");
  await expect(detail(page)).toHaveText("Sal a más tardar a las 5:05 · inicio de viaje a las 5:20");
  await expect(page.locator("#share")).toHaveText("Copiar enlace a esta ruta");
  await expect(page.locator("#open-settings")).toHaveAttribute("aria-label", "Ajustes");
  await expect(page).toHaveTitle("WhenBoat · Cuándo salir para el ferry");
  await expect(page.locator("#tt-title")).toHaveText("Horario");

  // Kept in this browser only: one key, never in the URL or a request.
  expect(await page.evaluate(() => localStorage.getItem("wb:lang"))).toBe("es");
  expect(page.url()).not.toMatch(/lang|=es\b/);
  expect(api.urls.slice(before).join("\n")).not.toMatch(/lang=|[?&]es\b/);

  // A reload keeps it.
  await page.reload();
  await expect(headline(page)).toHaveText(/^Sal /);
  await expect(page.locator("html")).toHaveAttribute("lang", "es");

  // Automatic again: the key is removed and the browser's language (English here) returns.
  await page.locator("#open-settings").click();
  await page.locator("#s-lang").selectOption("auto");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  expect(await page.evaluate(() => localStorage.getItem("wb:lang"))).toBeNull();
  await page.keyboard.press("Escape");
  await expect(headline(page)).toHaveText(/^Leave /);
  expect(problems).toEqual([]);
});

test.describe("a browser that prefers Traditional Chinese", () => {
  test.use({ locale: "zh-TW" });

  test("the next boat is announced with Chinese punctuation", async ({ page }) => {
    await openBoard(page, { path: LINK });
    await page.clock.runFor("00:18:00"); // 17:06: past the 5:20's leave time
    await expect(detail(page)).toHaveText("5:50 前出發 · 6:05 的渡輪");
    await expect(page.locator("#live")).toHaveText(/^\d+ 分鐘後從這裡出發。5:50 前出發 · 6:05 的渡輪$/);
  });

  test("answers in Traditional Chinese with no setting, and Settings names it Automatic", async ({ page }) => {
    const { problems } = await openBoard(page, { path: LINK });
    await expect(page.locator("html")).toHaveAttribute("lang", "zh-Hant");
    await expect(headline(page)).toHaveText("17 分鐘後從這裡出發");
    await expect(detail(page)).toHaveText("5:05 前出發 · 5:20 的渡輪");
    await page.locator("#open-settings").click();
    await expect(page.locator("#s-lang")).toHaveValue("auto");
    await expect(page.locator("#s-lang-auto")).toHaveText("自動（繁體中文）");
    expect(await page.evaluate(() => localStorage.getItem("wb:lang"))).toBeNull();
    expect(problems).toEqual([]);
  });
});

test.describe("a browser that prefers Spanish (Mexico)", () => {
  test.use({ locale: "es-MX" });

  test("the 404 page follows the browser's language", async ({ page }) => {
    await page.goto("/no-such-page");
    await expect(page.locator("html")).toHaveAttribute("lang", "es");
    await expect(page.locator("h1")).toHaveText("No hay barco en este muelle");
    await expect(page).toHaveTitle("Página no encontrada · WhenBoat");
  });
});

test("a stored pick wins over the browser's language, on Get the apps too", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("wb:lang", "vi"));
  await page.goto("/apps");
  await expect(page.locator("html")).toHaveAttribute("lang", "vi");
  await expect(page.locator("h1")).toHaveText("Tải ứng dụng");
  await expect(page.getByRole("link", { name: "Quyền riêng tư" }).first()).toBeVisible();
});
