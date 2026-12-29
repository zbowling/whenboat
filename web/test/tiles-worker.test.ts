// The Worker that serves the 3D map's closest tiles (worker/tiles.ts).
import { describe, expect, it } from "vitest";
import { handle } from "../worker/tiles.ts";

const NAME = "al-13--20.close0.0123456789ab.glb";
const asked: string[] = [];
const env = {
  TILES: {
    get: (key: string) => {
      asked.push(key);
      return Promise.resolve(key === NAME ? { body: new Response("glTF").body, httpEtag: '"e1"', size: 4 } : null);
    },
  },
};
const ask = (path: string, init?: RequestInit) => handle(new Request(`https://whenboat.app${path}`, init), env);

describe("the closest tiles", () => {
  it("serves a tile, kept for good by the browser", async () => {
    const got = await ask(`/tiles/${NAME}`);
    expect(got.status).toBe(200);
    expect(await got.text()).toBe("glTF");
    expect(got.headers.get("Content-Type")).toBe("model/gltf-binary");
    expect(got.headers.get("Cache-Control")).toContain("immutable");
    expect(got.headers.get("X-Content-Type-Options")).toBe("nosniff");
  });

  it("answers a browser that has the tile, and one that asks only for its size", async () => {
    expect((await ask(`/tiles/${NAME}`, { headers: { "If-None-Match": '"e1"' } })).status).toBe(304);
    const head = await ask(`/tiles/${NAME}`, { method: "HEAD" });
    expect(head.headers.get("Content-Length")).toBe("4");
    expect(await head.text()).toBe("");
  });

  it("never keeps a missing tile", async () => {
    const got = await ask("/tiles/al-1--1.close0.ffffffffffff.glb");
    expect(got.status).toBe(404);
    expect(got.headers.get("Cache-Control")).toBe("no-store");
  });

  it("asks the bucket only for tiles, and only reads", async () => {
    asked.length = 0;
    for (const path of ["/tiles/", "/tiles/secret.txt", "/tiles/a/b.0123456789ab.glb", "/tiles/al-13--20.close0.glb"])
      expect((await ask(path)).status).toBe(404);
    expect((await ask(`/tiles/${NAME}`, { method: "PUT" })).status).toBe(405);
    expect(asked).toEqual([]);
  });
});
