// Answers this site's /api from the sample data, and keeps what was written.
import type { Page } from "@playwright/test";
import type { Flags, FlagValue, UsageBy } from "../lib/api";
import * as sample from "./data";

export interface Mocked {
  /** Writes that weren't previews. */
  writes: { path: string; body: unknown }[];
  /** Status codes to answer with instead, by path (without its query). */
  fail: Record<string, number>;
  signedIn: boolean;
  /** Why the App Store's last read failed. */
  storeError: string | null;
}

export async function mockApi(page: Page): Promise<Mocked> {
  const state: Mocked = { writes: [], fail: {}, signedIn: true, storeError: null };
  const flags: Flags = structuredClone(sample.flags);
  await page.clock.setFixedTime(new Date(sample.NOW));
  await page.route("**/api/**", async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname.slice("/api/".length);
    const json = (body: unknown, code = 200) => route.fulfill({ status: code, json: body });
    const fail = state.signedIn ? state.fail[path] : 401;
    if (fail) return json({ error: { code: "x", message: `Sample failure ${fail}.` } }, fail);
    if (path === "me") return json({ email: "operator@example.com" });
    if (path === "flags") return json(flags);
    if (path === "usage")
      return json(sample.usage(Number(url.searchParams.get("days")), url.searchParams.get("by") as UsageBy));
    if (path === "router") return json(sample.routers(Number(url.searchParams.get("days"))));
    if (path === "stores") {
      if (route.request().method() === "POST") {
        state.writes.push({ path, body: null });
        state.storeError = null;
      }
      const stores = sample.stores(Number(url.searchParams.get("days")));
      stores.stores[0]!.error = state.storeError;
      return json(stores);
    }
    if (path === "regions/sfbay/status") return json(sample.status);
    if (path === "regions/sfbay/advisories") return json(sample.advisories);
    if (path === "regions/sfbay/pushes") return json(sample.pushes);
    const flag = flags.flags.find((f) => `flags/${f.name}` === path);
    if (!flag || route.request().method() !== "PUT")
      return json({ error: { code: "x", message: "No such path." } }, 404);
    const { value } = route.request().postDataJSON() as { value: FlagValue | null };
    const next = {
      ...flag,
      value: value ?? flag.builtIn,
      setBy: value === null ? ("app" as const) : ("admin" as const),
    };
    if (url.searchParams.get("preview") !== "true") {
      state.writes.push({ path, body: { value } });
      Object.assign(flag, next);
    }
    return json({ flag: next });
  });
  return state;
}
