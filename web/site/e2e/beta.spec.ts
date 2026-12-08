// whenboat.com's beta sign-up (new versions first): the section's words, the form with and
// without JavaScript (the API routed in the browser), the real Worker under
// wrangler dev (local D1, simulated email: nothing leaves the machine), the
// unsubscribe page, and axe on all of it.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page, type Request } from "@playwright/test";
import { openSite } from "./support";

const unique = () => `e2e-${Math.random().toString(36).slice(2, 10)}@example.com`;

async function seriousViolations(page: Page) {
  const r = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"])
    .analyze();
  return r.violations
    .filter((v) => v.impact === "serious" || v.impact === "critical")
    .map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`);
}

async function fill(page: Page, email: string) {
  const form = page.locator("#beta-form");
  await form.getByLabel("Email", { exact: true }).fill(email);
  await form.getByLabel("iPhone & iPad").check();
  await form.getByLabel("Android").check();
  await form.getByLabel("Email me occasional updates").check();
  return form;
}

test("the form: email, three platforms, an unticked updates box, a hidden honeypot, a privacy line", async ({
  page,
}) => {
  await openSite(page);
  const form = page.locator("#beta-form");
  await expect(page.getByRole("heading", { name: "Get new versions first." })).toBeVisible();
  await expect(page.locator("#beta")).toContainText("New versions go to the beta before the App Store");
  await expect(page.locator("#beta")).toContainText("Android's beta isn't open yet");
  await expect(form).toHaveAttribute("method", "post");
  await expect(form).toHaveAttribute("action", "/api/beta");
  await expect(form.getByLabel("Email", { exact: true })).toHaveAttribute("type", "email");
  await expect(form.getByLabel("Email", { exact: true })).toHaveAttribute("required", "");
  for (const name of ["iPhone & iPad", "Mac", "Android", "Email me occasional updates"])
    await expect(form.getByLabel(name)).not.toBeChecked();
  // The honeypot is out of sight, out of the tab order and out of the accessibility tree.
  const trap = form.locator("input[name=website]");
  await expect(trap).toHaveAttribute("tabindex", "-1");
  await expect(trap).not.toBeInViewport();
  await expect(form.getByRole("textbox")).toHaveCount(1);
  await expect(form.getByRole("link", { name: "Privacy" })).toHaveAttribute(
    "href",
    "/privacy#beta-sign-up-whenboatcom",
  );
  // The link lands on the policy's own section.
  await page.goto("/privacy");
  await expect(page.locator("#beta-sign-up-whenboatcom")).toHaveCount(1);
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("the plain form posts urlencoded fields to /api/beta and lands on /beta/thanks", async ({ page }) => {
    let posted: Request | null = null;
    await page.route("**/api/beta", async (route) => {
      posted = route.request();
      await route.fulfill({ status: 303, headers: { Location: "/beta/thanks" } });
    });
    await page.goto("/");
    const form = await fill(page, "rider@example.com");
    await form.getByRole("button", { name: "Send me the beta links" }).click();
    await expect(page).toHaveURL(/\/beta\/thanks$/);
    await expect(page.locator("h1")).toHaveText("Thanks. You're on the list.");
    await expect(page.getByRole("link", { name: "Join the WhenBoat beta" })).toHaveAttribute(
      "href",
      "https://testflight.apple.com/join/ZcWqUUXm",
    );
    await expect(page.getByRole("link", { name: "Join the Woodstock beta" })).toHaveAttribute(
      "href",
      "https://testflight.apple.com/join/QN61Fvu9",
    );
    const req = posted as Request | null;
    expect(req?.method()).toBe("POST");
    expect(req?.headers()["content-type"]).toBe("application/x-www-form-urlencoded");
    expect(req?.postData()).toBe("email=rider%40example.com&platform=iphone&platform=android&updates=1&website=");
  });

  test("against the real Worker (local D1): a sign-up lands on thanks, twice, the same way", async ({ page }) => {
    const email = unique();
    for (let i = 0; i < 2; i++) {
      await page.goto("/");
      const form = await fill(page, email);
      await form.getByRole("button", { name: "Send me the beta links" }).click();
      await expect(page).toHaveURL(/\/beta\/thanks$/);
    }
  });
});

test.describe("with JavaScript", () => {
  test("sends the same fields as JSON and thanks in place, in the live region", async ({ page }) => {
    let body: unknown = null;
    await page.route("**/api/beta", async (route) => {
      body = route.request().postDataJSON();
      expect(route.request().headers()["content-type"]).toBe("application/json");
      await route.fulfill({ status: 200, contentType: "application/json", body: '{"ok":true}' });
    });
    await openSite(page);
    const form = await fill(page, "rider@example.com");
    await form.getByLabel("Android").uncheck();
    await form.getByRole("button", { name: "Send me the beta links" }).click();
    const status = page.locator("#beta-status");
    await expect(status).toHaveAttribute("role", "status");
    await expect(status).toHaveText("Thanks. You're on the list.");
    const done = page.locator("#beta-done");
    await expect(done.getByRole("link", { name: "Join the WhenBoat beta" })).toBeVisible();
    await expect(form).toBeHidden();
    // Focus moves to the thanks, not back to the page (the button it was on is hidden).
    await expect(done.locator("[data-focus]")).toBeFocused();
    await expect(page).toHaveURL(/\/$/);
    expect(body).toEqual({ email: "rider@example.com", platforms: ["iphone"], updates: true, website: "" });
    expect(await seriousViolations(page)).toEqual([]);
  });

  test("a refused sign-up says so in place and keeps the form", async ({ page }) => {
    await page.route("**/api/beta", (route) =>
      route.fulfill({ status: 400, contentType: "application/json", body: '{"ok":false,"error":"email"}' }),
    );
    await openSite(page);
    const form = await fill(page, "rider@example.com");
    await form.getByRole("button", { name: "Send me the beta links" }).click();
    await expect(page.locator("#beta-status")).toHaveText(
      "That didn't go through. Check your email address and try again in a minute.",
    );
    await expect(form).toBeVisible();
    await expect(form.getByRole("button", { name: "Send me the beta links" })).toBeEnabled();
  });

  test("against the real Worker (local D1): the script's sign-up is thanked, with no CSP violations", async ({
    page,
  }) => {
    const problems: string[] = [];
    page.on("console", (m) => {
      if (/Content Security Policy|Refused to/i.test(m.text())) problems.push(m.text());
    });
    await openSite(page);
    const form = await fill(page, unique());
    await form.getByRole("button", { name: "Send me the beta links" }).click();
    await expect(page.locator("#beta-status")).toContainText("Thanks. You're on the list.");
    expect(problems).toEqual([]);
  });
});

test("the Worker refuses another origin, and serves only /api/*", async ({ request, baseURL }) => {
  const other = await request.post("/api/beta", {
    headers: { Origin: "https://evil.example", "Content-Type": "application/json" },
    data: { email: "rider@example.com" },
  });
  expect(other.status()).toBe(403);
  const same = await request.post("/api/beta", {
    headers: { Origin: new URL(baseURL ?? "").origin, "Content-Type": "application/json" },
    data: { email: unique() },
  });
  expect(same.status()).toBe(200);
  expect(await same.json()).toEqual({ ok: true });
  expect(same.headers()["cache-control"]).toBe("no-store");
  // Pages still come straight from assets, with the site's headers.
  const home = await request.get("/");
  expect(home.headers()["content-security-policy"]).toContain("form-action 'self'");
});

test("unsubscribe: the link shows a confirm page (nothing happens on GET), the button posts, one-click gets 200", async ({
  page,
  request,
}) => {
  const token = "0123456789abcdef0123456789abcdef";
  await page.goto(`/api/beta/unsubscribe?token=${token}`);
  await expect(page.locator("h1")).toHaveText("Stop WhenBoat beta emails?");
  await expect(page.locator("input[name=token]")).toHaveValue(token);
  await expect(page.locator("meta[name=robots]")).toHaveAttribute("content", "noindex");
  expect(await seriousViolations(page)).toEqual([]);
  await page.getByRole("button", { name: "Unsubscribe" }).click();
  await expect(page).toHaveURL(/\/beta\/unsubscribed$/);
  await expect(page.locator("h1")).toHaveText("You're unsubscribed.");
  // RFC 8058: a mail app's POST to the List-Unsubscribe address, with no Origin.
  const oneClick = await request.post(`/api/beta/unsubscribe?token=${token}`, {
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    data: "List-Unsubscribe=One-Click",
  });
  expect(oneClick.status()).toBe(200);
  const incomplete = await request.get("/api/beta/unsubscribe");
  expect(incomplete.status()).toBe(400);
});

for (const path of ["/beta/thanks", "/beta/try-again", "/beta/unsubscribed"])
  test(`${path}: not indexed, no canonical, accessible`, async ({ page }) => {
    await openSite(page, path);
    await expect(page.locator("meta[name=robots]")).toHaveAttribute("content", "noindex");
    await expect(page.locator("link[rel=canonical]")).toHaveCount(0);
    expect(await seriousViolations(page)).toEqual([]);
  });
