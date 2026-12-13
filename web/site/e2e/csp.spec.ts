// whenboat.com's CSP is script-src/style-src 'self'. The build already fails
// on inline code (astro.site.config.mjs); these check the served site: the
// header, no inline code in any built page, no violations while the island
// runs, nothing third-party, and nothing stored (no cookies, no analytics).
import { expect, test } from "@playwright/test";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { openSite } from "./support";

const DIST = fileURLToPath(new URL("../../dist-site/", import.meta.url));
const pages = readdirSync(DIST).filter((f) => f.endsWith(".html"));

test("every built page is free of inline scripts, styles and islands", () => {
  expect(pages).toEqual(
    expect.arrayContaining(["index.html", "privacy.html", "terms.html", "licenses.html", "support.html", "404.html"]),
  );
  for (const f of pages) {
    const html = readFileSync(`${DIST}${f}`, "utf8");
    const scripts = [...html.matchAll(/<script\b[^>]*>/gi)].map((m) => m[0]);
    // A JSON-LD data block (the home page's structured data) is data, not code: CSP never runs it.
    for (const tag of scripts.filter((s) => !s.includes('type="application/ld+json"')))
      expect(tag, `${f}: ${tag}`).toMatch(/\bsrc="\/_astro\/[^"]+\.js"/);
    expect(html, `${f}: <style>`).not.toMatch(/<style\b/i);
    expect(html, `${f}: style attribute`).not.toMatch(/\sstyle=/i);
    expect(html, `${f}: client:* island`).not.toMatch(/<astro-island\b/i);
  }
});

test("the served page carries the site's CSP and the board's security headers", async ({ request }) => {
  const res = await request.get("/");
  const h = res.headers();
  const csp = h["content-security-policy"] ?? "";
  expect(csp).toContain("script-src 'self';");
  expect(csp).toContain("style-src 'self';");
  expect(csp).toContain("connect-src 'self';");
  expect(csp).toContain("default-src 'none'");
  expect(csp).not.toContain("unsafe-inline");
  expect(h["x-content-type-options"]).toBe("nosniff");
  expect(h["x-frame-options"]).toBe("DENY");
  expect(h["referrer-policy"]).toBe("no-referrer");
  expect(h["cross-origin-opener-policy"]).toBe("same-origin");
  // whenboat.com never asks for location; only the board (whenboat.app) allows it for itself.
  expect(h["permissions-policy"]).toContain("geolocation=()");
  expect(h["permissions-policy"]).not.toContain("geolocation=(self)");
  // The clock's timetable is fetched once a day per browser, not on every visit.
  const data = await request.get("/data/sfbay-snapshot.deflate");
  expect(data.headers()["cache-control"]).toBe("public, max-age=86400");
});

test("no CSP violations, no third-party requests, no cookies or storage while the clock runs", async ({
  page,
  context,
  baseURL,
}) => {
  const problems: string[] = [];
  const hosts = new Set<string>();
  page.on("console", (m) => {
    if (/Content Security Policy|Refused to/i.test(m.text())) problems.push(m.text());
  });
  page.on("request", (r) => hosts.add(new URL(r.url()).host));
  await openSite(page);
  await page.getByTestId("step-access").getByRole("button", { name: "One minute more" }).click();
  await page.getByRole("button", { name: "Switch direction" }).click();
  await page.getByRole("switch").click();
  await page.locator("#horn").click();
  expect(problems).toEqual([]);
  // Only the site's own origin, wherever the test server runs (SITE_PORT).
  expect([...hosts]).toEqual([new URL(baseURL ?? "").host]);
  expect(await context.cookies()).toEqual([]);
  expect(await page.evaluate(() => localStorage.length + sessionStorage.length)).toBe(0);
});
