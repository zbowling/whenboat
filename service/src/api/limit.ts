// Limits each client's uncached work on the API (docs/api.md "Rate limit"): a
// storage read, the vehicle-positions poller, a basemap range or content file,
// and a telemetry, sharing, travel or search post. Cache hits never count. The
// client's IP address is the limiter's key and nothing else: never stored or
// logged.

import { errorText } from "../lib/errors.ts";

/** The slice of the Workers rate-limiting binding used here. */
export interface Limiter {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}

/**
 * The limiter's key for a client: an IPv4 address as it is, an IPv6 address
 * cut to its /64 (one home or phone network can hold a whole /64, so the full
 * address would let it rotate freely). Same rule as whenboat.com's sign-up
 * limiter (web/site/worker/beta.ts).
 */
export function limiterKey(ip: string): string {
  const raw = ip.trim().toLowerCase();
  if (!raw.includes(":")) return raw;
  // An IPv4-mapped address (::ffff:203.0.113.7) is keyed on its IPv4 part.
  const v4 = /(\d{1,3}(?:\.\d{1,3}){3})$/.exec(raw);
  if (v4?.[1]) return v4[1];
  const [head = "", tail] = raw.split("::", 2);
  const left = head ? head.split(":") : [];
  const right = tail ? tail.split(":") : [];
  const groups =
    tail === undefined
      ? left
      : [...left, ...Array<string>(Math.max(0, 8 - left.length - right.length)).fill("0"), ...right];
  const prefix = groups.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, "") || "0");
  while (prefix.length < 4) prefix.push("0");
  return `${prefix.join(":")}::/64`;
}

/**
 * The address Cloudflare gives every Worker's request to another zone's
 * hostname, whichever account's Worker sent it. Such a request also carries
 * `CF-Worker`, the sending Worker's zone, set by Cloudflare.
 */
export const WORKER_CLIENT_IP = "2a06:98c0:3600::103";

/** WhenBoat's own Workers (the web board, whenboat.com, the MCP server) live in these zones. */
export const OWN_ZONES: readonly string[] = ["whenboat.app", "whenboat.com"];

/**
 * The API's admission check for one request, or undefined when nothing
 * limits it:
 * - no binding (local tests);
 * - no `CF-Connecting-IP`, which every request from the internet carries and
 *   only an internal caller (a service binding) lacks;
 * - a Worker in one of WhenBoat's own zones (`OWN_ZONES`), such as the MCP
 *   server, which answers many people from one address.
 *
 * Every other zone's Workers share `WORKER_CLIENT_IP`, so each such zone is
 * keyed on its own (`worker:<zone>`): one stranger's Worker can't use up
 * another's allowance. `CF-Worker` is trusted only with that address, which
 * no client on the internet has. A limiter that fails lets the request
 * through, so an outage of the limiter never takes the API down with it.
 */
export function admission(
  limiter: Limiter | undefined,
  ip: string | null,
  worker: string | null,
  log: (message: string) => void,
): (() => Promise<boolean>) | undefined {
  if (!limiter || !ip?.trim()) return undefined;
  let key = limiterKey(ip);
  if (key === limiterKey(WORKER_CLIENT_IP)) {
    const zone = worker?.trim().toLowerCase() ?? "";
    if (OWN_ZONES.includes(zone)) return undefined;
    if (zone) key = `worker:${zone}`;
  }
  return async () => {
    try {
      return (await limiter.limit({ key })).success;
    } catch (e) {
      log(`rate limiter: ${errorText(e)}`);
      return true;
    }
  };
}
