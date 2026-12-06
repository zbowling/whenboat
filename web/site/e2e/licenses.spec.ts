// Third-party code whenboat.com sends to the browser must travel with its
// notices: MIT asks for the copyright notice and permission notice in every
// copy, Apache-2.0 for the license text. The build keeps the libraries'
// own @license banners in the shipped JavaScript and writes every shipped
// package's copyright notice and full license text, read from its own
// package, to /third-party-notices.txt. The package list there is Rolldown's
// module list for the browser build (astro.site.config.mjs), never typed by
// hand, and /licenses must name exactly those libraries.
import { expect, test } from "@playwright/test";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

const WEB = fileURLToPath(new URL("../../", import.meta.url));
const ASSETS = `${WEB}dist-site/_astro/`;
const NOTICES = "/third-party-notices.txt";

interface Entry {
  name: string;
  /** null for source adapted into the repo (shadcn/ui), not an npm package. */
  version: string | null;
  license: string;
  body: string;
}

/** The notices file's sections: "Package: name@version" or "Adapted from: name", "License: …", then the texts. */
function parse(text: string): Entry[] {
  return text
    .split(/^-{20,}$/m)
    .map((s) => {
      const pkg = /^Package: (.+)@([^@\s]+)$/m.exec(s);
      const adapted = /^Adapted from: (.+)$/m.exec(s);
      const license = /^License: (.+)$/m.exec(s);
      if (!license) return null;
      if (pkg) return { name: pkg[1]!, version: pkg[2]!, license: license[1]!, body: s };
      return adapted ? { name: adapted[1]!, version: null, license: license[1]!, body: s } : null;
    })
    .filter((e): e is Entry => e !== null);
}

const pkgJson = (name: string) =>
  JSON.parse(readFileSync(`${WEB}node_modules/${name}/package.json`, "utf8")) as { version: string; license: string };
const licenseText = (name: string) => {
  const file = readdirSync(`${WEB}node_modules/${name}`).find((f) => /^licen[cs]e(\.(md|txt))?$/i.test(f));
  return file ? readFileSync(`${WEB}node_modules/${name}/${file}`, "utf8").trim() : "";
};
const shippedJs = () =>
  readdirSync(ASSETS)
    .filter((f) => f.endsWith(".js"))
    .map((f) => readFileSync(`${ASSETS}${f}`, "utf8"))
    .join("\n");

test("the shipped JavaScript keeps each library's own license banner", () => {
  const banners = [...shippedJs().matchAll(/@license React\s*\n\s*\*\s*([\w.-]+\.js)/g)].map((m) => m[1]);
  expect(banners).toEqual(
    expect.arrayContaining([
      "react.production.js",
      "react-jsx-runtime.production.js",
      "react-dom.production.js",
      "react-dom-client.production.js",
      "scheduler.production.js",
    ]),
  );
});

test("every script on the server is one a page loads (nothing unlisted ships)", () => {
  const js = readdirSync(ASSETS).filter((f) => f.endsWith(".js"));
  const pages = readdirSync(`${WEB}dist-site`).filter((f) => f.endsWith(".html"));
  const loaded = new Set(
    pages.flatMap((f) =>
      [...readFileSync(`${WEB}dist-site/${f}`, "utf8").matchAll(/<script\b[^>]*\bsrc="\/_astro\/([^"]+\.js)"/g)].map(
        (m) => m[1]!,
      ),
    ),
  );
  for (let grew = true; grew;) {
    grew = false;
    for (const f of [...loaded])
      for (const m of readFileSync(`${ASSETS}${f}`, "utf8").matchAll(/(?:from|import\()\s*"\.\/([^"]+\.js)"/g))
        if (!loaded.has(m[1]!)) grew = loaded.add(m[1]!).size > 0;
  }
  expect(js.sort()).toEqual([...loaded].sort());
});

test("/third-party-notices.txt carries every shipped package's notice and full license text", async ({ request }) => {
  const res = await request.get(NOTICES);
  expect(res.status()).toBe(200);
  expect(res.headers()["content-type"]).toMatch(/^text\/plain/);
  const entries = parse(await res.text());
  const names = entries.map((e) => e.name);
  // What the browser bundle really contains (the build reads Rolldown's module list).
  expect(names).toEqual(
    expect.arrayContaining([
      "react",
      "react-dom",
      "scheduler",
      "@radix-ui/react-slot",
      "class-variance-authority",
      "clsx",
      "tailwindcss",
      "shadcn/ui",
    ]),
  );
  // Server-rendered only: Separator draws HTML at build time and ships no code.
  expect(names).not.toContain("@radix-ui/react-separator");
  // shadcn/ui is copied source (site/components/ui), with its license kept beside it.
  const shadcn = entries.find((e) => e.name === "shadcn/ui")!;
  expect(shadcn.license).toBe("MIT");
  const vendored = readFileSync(`${WEB}site/components/ui/LICENSE.txt`, "utf8").trim();
  expect(vendored).toContain("Copyright (c) 2023 shadcn");
  expect(shadcn.body).toContain(vendored);
  for (const e of entries.filter((x) => x.version !== null)) {
    const pkg = pkgJson(e.name);
    expect(e.version, e.name).toBe(pkg.version);
    expect(e.license, e.name).toBe(pkg.license);
    const text = licenseText(e.name);
    expect(text, `${e.name} has a license file`).not.toBe("");
    expect(e.body, `${e.name}: full license text`).toContain(text);
    expect(text, `${e.name}: copyright notice`).toMatch(/Copyright/);
  }
});

test("/licenses names exactly the libraries shipped, and links to their notices", async ({ page, request }) => {
  const shipped = parse(await (await request.get(NOTICES)).text()).map((e) => e.name);
  /** A word or phrase /licenses uses for each package, and for no other. */
  const NAMES: Record<string, string> = {
    react: "React",
    "react-dom": "React DOM",
    scheduler: "Scheduler",
    "@radix-ui/react-slot": "Slot",
    "@radix-ui/react-compose-refs": "Compose Refs",
    "@radix-ui/react-separator": "Separator",
    "class-variance-authority": "class-variance-authority",
    clsx: "clsx",
    tailwindcss: "Tailwind CSS",
    "shadcn/ui": "shadcn/ui",
    "@astrojs/react": "Astro's React renderer",
  };
  await page.goto("/licenses");
  const section = page.locator(".prose ul").first();
  for (const name of shipped) {
    expect(NAMES[name], `a /licenses name for ${name}`).toBeDefined();
    await expect(section, name).toContainText(NAMES[name]!);
  }
  for (const [name, label] of Object.entries(NAMES))
    if (!shipped.includes(name)) await expect(section, `${name} is not shipped`).not.toContainText(label);
  await expect(page.locator(".prose a[href$='/third-party-notices.txt']")).toHaveCount(1);
});
