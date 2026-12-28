// whenboat-router inside workerd, with no container behind it: only what it
// answers before it needs one (docs/domain/travel-router.md).
import { createExecutionContext, runInDurableObject } from "cloudflare:test";
import { env as bindings } from "cloudflare:workers";
import { expect, it } from "vitest";
import { DAILY_QUESTIONS } from "../../src/lib/router/cap.ts";
import Router, { type Env } from "../../src/router/index.ts";

const env = bindings as unknown as Env;

it("answers no question past the day's allowance, and starts no container for it", async () => {
  const day = Math.floor(Date.now() / 86_400_000);
  const spent = { day, asked: DAILY_QUESTIONS };
  const valhalla = env.VALHALLA.getByName("sfbay");
  await runInDurableObject(valhalla, (_, state) => {
    state.storage.kv.put("asked", spent);
  });
  const router = new Router(createExecutionContext(), env);
  const answer = await router.travel({
    region: "sfbay",
    terminal: "oakland",
    direction: "to",
    point: [377895, -1223965],
  });
  expect(answer).toEqual({ retryAfter: expect.any(Number) as number });
  const kept = await runInDurableObject(valhalla, (_, state) => state.storage.kv.get("asked"));
  expect(kept).toEqual(spent);
});
