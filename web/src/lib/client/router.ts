// Asks the service how long the way is between a place the rider pinned and a
// terminal (docs/domain/travel-router.md). A question holds the rounded point,
// the terminal and the direction, and nothing about the rider. While there is
// no answer the travel table's minutes stand.

import { routerPoint } from "../engine/arrive";
import { type Question, readRoutes, type Routes } from "./ends";

/** The router can take 15 seconds to wake. */
const TIMEOUT_MS = 20_000;
/** Before asking again after no answer, or a refusal that gives no time. */
const RETRY_MS = 60_000;
const MAX_WAIT_SECONDS = 24 * 3600;

export interface RouterDeps {
  /** `{api}/v1/regions/{region}/travel` */
  url: string;
  now: () => number;
}

const nameOf = (q: Question) => [routerPoint(q.latE6, q.lonE6), q.terminal, q.leg].join("|");

/** Flow: docs/flows/arrive-by.md#ask-the-router */
export function createRouter(deps: RouterDeps) {
  const asking = new Map<string, Promise<Routes | null>>();
  /** Questions the service can't answer: a place or a terminal it doesn't cover. */
  const refused = new Set<string>();
  let quietUntil = 0;
  /** Questions go one after another: the router is slow with several at once. */
  let turn: Promise<unknown> = Promise.resolve();
  const quiet = () => deps.now() < quietUntil || !navigator.onLine;

  function later(seconds: number | null): null {
    const wait = seconds === null ? RETRY_MS : Math.min(seconds, MAX_WAIT_SECONDS) * 1000;
    quietUntil = Math.max(quietUntil, deps.now() + wait);
    return null;
  }

  async function send(q: Question): Promise<Routes | null> {
    try {
      const res = await fetch(deps.url, {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify({
          terminal: q.terminal,
          direction: q.leg === "to" ? "to" : "from",
          point: routerPoint(q.latE6, q.lonE6),
        }),
        credentials: "omit",
        cache: "no-store",
        referrerPolicy: "no-referrer",
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (res.status === 400 || res.status === 404) {
        refused.add(nameOf(q));
        return null;
      }
      if (!res.ok) {
        const after = Number(res.headers.get("retry-after") ?? "");
        return later(after > 0 ? after : null);
      }
      return readRoutes(await res.json()) ?? later(null);
    } catch {
      return later(null);
    }
  }

  return {
    /**
     * The answer, or null: not now, or never. The same question while one is out is one request.
     * `still` is read when its turn comes: a question the rider no longer allows isn't sent.
     */
    ask(q: Question, still: () => boolean = () => true): Promise<Routes | null> {
      const name = nameOf(q);
      const out = asking.get(name);
      if (out) return out;
      if (refused.has(name) || quiet()) return Promise.resolve(null);
      const sent = turn.then(() => (quiet() || !still() ? null : send(q))).finally(() => asking.delete(name));
      turn = sent;
      asking.set(name, sent);
      return sent;
    },
  };
}
export type Router = ReturnType<typeof createRouter>;
