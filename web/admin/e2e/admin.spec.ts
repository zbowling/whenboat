// The dashboard's page on sample answers of the admin API.
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { mockApi, type Mocked } from "./mock";

let api: Mocked;
test.beforeEach(async ({ page }) => {
  api = await mockApi(page);
});

test("the overview says how things are, and what is off", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/Everything is running\.\s*1 feature is off\./);
  await expect(page.getByText("Good through")).toBeVisible();
  await expect(page.getByRole("link", { name: "Parking" })).toBeVisible();
  await expect(page.getByText("devices so far today, 67 devices this month.")).toBeVisible();
  await expect(page.getByText("About 20% of downloads share.")).toBeVisible();
});

test("a switch is asked about before it is written", async ({ page }) => {
  await page.goto("/#features");
  const likely = page.getByRole("switch", { name: "Likely boat" });
  await likely.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("from on to off");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toBeHidden();
  expect(api.writes).toEqual([]);

  await likely.click();
  await dialog.getByRole("button", { name: "Turn off" }).click();
  await expect(likely).not.toBeChecked();
  expect(api.writes).toEqual([{ path: "flags/likelyBoat", body: { value: false } }]);
});

test("a refused switch says why and stays as it was", async ({ page }) => {
  await page.goto("/#features");
  await expect(page.getByRole("switch", { name: "Likely boat" })).toBeChecked();
  api.fail["flags/likelyBoat"] = 503;
  await page.getByRole("switch", { name: "Likely boat" }).click();
  await expect(page.getByRole("alert")).toContainText("Sample failure 503");
  await expect(page.getByRole("button", { name: "Turn off" })).toBeDisabled();
});

test("a failed read keeps the last answer and says so", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("Good through")).toBeVisible();
  api.fail["regions/sfbay/status"] = 502;
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect(page.getByTestId("freshness")).toContainText("Can’t reach the API");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("The API isn’t answering.");
  await expect(page.getByText("Good through")).toBeVisible();
});

test("a failed read of one part says so above its last answer", async ({ page }) => {
  await page.goto("/#usage");
  await expect(page.getByRole("heading", { name: "Timetable" })).toBeVisible();
  api.fail.usage = 502;
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect(page.getByRole("alert")).toContainText("Sample failure 502");
  await expect(page.getByRole("heading", { name: "Timetable" })).toBeVisible();
});

test("a failed sign-out says so and stays", async ({ page }) => {
  api.fail["auth/sign-out"] = 502;
  await page.goto("/");
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("alert")).toHaveText("You’re still signed in. Try again.");
});

test("downloads are listed by store and version, and a failed read says why", async ({ page }) => {
  await page.goto("/#downloads");
  await expect(page.getByRole("table", { name: "App Store, by version" })).toContainText("WhenBoat 1.3.0");
  const play = page.getByRole("table", { name: "Google Play, by version" });
  await expect(play).toContainText("WhenBoat 1.3.0 (20)");
  await expect(play).toContainText("WhenBoat build 16");
  await expect(page.getByText("In review")).toBeVisible();
  await page.getByText("Show the numbers").first().click();
  await expect(page.getByRole("columnheader", { name: "Day" }).first()).toBeVisible();
  api.storeError = "App Store Connect answered 403 for 2027-01-03.";
  await page.getByLabel("Time").selectOption("Last 7 days");
  await expect(page.getByRole("alert").first()).toContainText("answered 403");
});

test("refresh has the stores read again, and says when it can't", async ({ page }) => {
  api.storeError = "App Store Connect answered 403 for 2027-01-03.";
  await page.goto("/#downloads");
  await expect(page.getByRole("alert")).toContainText("answered 403");
  const refresh = page.getByRole("button", { name: "Refresh" });
  await refresh.click();
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(refresh).toBeEnabled();
  expect(api.writes).toEqual([{ path: "stores", body: null }]);

  api.fail.stores = 503;
  await refresh.click();
  await expect(page.getByRole("alert").first()).toContainText("Sample failure 503.");
  await expect(refresh).toBeEnabled();
});

test("travel times show what was asked, how fast, and the container", async ({ page }) => {
  await page.goto("/#travel");
  await expect(page.getByText(/questions so far today, 1 not answered\./)).toBeVisible();
  await expect(page.getByRole("table", { name: "Answers by how long they took" })).toContainText("1 s to 3 s");
  await expect(page.getByText(/2\.2 s each/)).toBeVisible();
  await expect(page.getByText(/of 1,024 MB/)).toBeVisible();
  await page.getByText("Show the numbers").click();
  await expect(page.getByRole("columnheader", { name: "Minutes running" })).toBeVisible();
  await expect(page.getByRole("cell", { name: "Not read" }).first()).toBeVisible();
  await expect(page.getByRole("cell", { name: "0", exact: true }).last()).toBeVisible();
});

test("someone signed out sees only the way in", async ({ page }) => {
  api.signedIn = false;
  await page.goto("/?error=forbidden");
  await expect(page.getByRole("button", { name: "Sign in with GitHub" })).toBeVisible();
  await expect(page.getByRole("alert")).toHaveText("That GitHub account can’t open this dashboard.");
  await expect(page.getByRole("navigation")).toHaveCount(0);
});

for (const colorScheme of ["light", "dark"] as const)
  for (const at of ["", "#features", "#usage", "#downloads", "#travel", "#alerts"])
    test(`is accessible and fits a phone: ${at || "overview"}, ${colorScheme}`, async ({ page }) => {
      const problems: string[] = [];
      page.on("console", (m) => {
        if (m.type() === "error") problems.push(m.text());
      });
      await page.emulateMedia({ colorScheme });
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(`/${at}`);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await expect(page.getByTestId("freshness")).toContainText("Updated");
      expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
      for (const width of [390, 320]) {
        await page.setViewportSize({ width, height: 844 });
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      }
      expect(problems).toEqual([]);
    });
