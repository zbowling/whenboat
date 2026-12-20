// The API's rate-limit key and admission check (src/api/limit.ts).
import { describe, expect, it } from "vitest";
import { admission, limiterKey, WORKER_CLIENT_IP } from "../../src/api/limit.ts";

describe("limiterKey", () => {
  it("keeps an IPv4 address and cuts an IPv6 address to its /64", () => {
    expect(limiterKey("203.0.113.7")).toBe("203.0.113.7");
    expect(limiterKey("::ffff:203.0.113.7")).toBe("203.0.113.7");
    expect(limiterKey("2001:DB8:0:12:aaaa:bbbb:cccc:dddd")).toBe("2001:db8:0:12::/64");
    expect(limiterKey("2001:db8::1")).toBe("2001:db8:0:0::/64");
    expect(limiterKey("2001:db8:0:12::1")).toBe(limiterKey("2001:db8:0:12:ffff::9"));
  });
});

describe("admission", () => {
  it("asks the limiter with the client's key", async () => {
    const keys: string[] = [];
    const admit = admission(
      { limit: ({ key }) => (keys.push(key), Promise.resolve({ success: keys.length < 2 })) },
      "2001:db8::1",
      null,
      () => undefined,
    );
    expect(await admit?.()).toBe(true);
    expect(await admit?.()).toBe(false);
    expect(keys).toEqual(["2001:db8:0:0::/64", "2001:db8:0:0::/64"]);
  });

  it("limits nothing without a binding or a client address (an internal caller)", () => {
    const limiter = { limit: () => Promise.resolve({ success: false }) };
    expect(admission(undefined, "203.0.113.7", null, () => undefined)).toBeUndefined();
    expect(admission(limiter, null, null, () => undefined)).toBeUndefined();
    expect(admission(limiter, " ", null, () => undefined)).toBeUndefined();
  });

  it("lets the request through when the limiter fails, logging only its message", async () => {
    const logs: string[] = [];
    const admit = admission({ limit: () => Promise.reject(new Error("limiter down")) }, "203.0.113.7", null, (m) =>
      logs.push(m),
    );
    expect(await admit?.()).toBe(true);
    expect(logs).toEqual(["rate limiter: limiter down"]);
  });

  it("keys another zone's Workers by their zone, and never limits WhenBoat's own", async () => {
    const keys: string[] = [];
    const limiter = { limit: ({ key }: { key: string }) => (keys.push(key), Promise.resolve({ success: true })) };
    await admission(limiter, WORKER_CLIENT_IP, "Example.com", () => undefined)?.();
    await admission(limiter, WORKER_CLIENT_IP, null, () => undefined)?.();
    expect(keys).toEqual(["worker:example.com", "2a06:98c0:3600:0::/64"]);
    expect(admission(limiter, WORKER_CLIENT_IP, "whenboat.app", () => undefined)).toBeUndefined();
    expect(admission(limiter, WORKER_CLIENT_IP, "whenboat.com", () => undefined)).toBeUndefined();
    // A client on the internet can send CF-Worker, but not from the Workers' address.
    await admission(limiter, "203.0.113.7", "whenboat.app", () => undefined)?.();
    expect(keys.at(-1)).toBe("203.0.113.7");
  });
});
