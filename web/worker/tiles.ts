// Serves the 3D map's closest tiles from the R2 bucket bound as TILES. A name holds a hash of the file's content, so a file
// never changes and a page that was open during a deploy still finds its own.
// Rules: docs/platforms/web.md, "Domains and deployment".

interface Stored {
  body: ReadableStream | null;
  httpEtag: string;
  size: number;
}

export interface TilesEnv {
  TILES: { get(key: string): Promise<Stored | null> };
}

const NAME = /^\/tiles\/([a-z0-9-]+(?:\.[a-z0-9-]+)*\.[0-9a-f]{12}\.glb)$/;

/** _headers covers Static Assets only, so the Worker's answers carry their own. */
const SAFE = {
  "Cross-Origin-Resource-Policy": "same-origin",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
};

function refuse(status: number, extra: Record<string, string> = {}): Response {
  return new Response(null, { status, headers: { ...SAFE, "Cache-Control": "no-store", ...extra } });
}

export async function handle(request: Request, env: TilesEnv): Promise<Response> {
  if (request.method !== "GET" && request.method !== "HEAD") return refuse(405, { Allow: "GET, HEAD" });
  const name = NAME.exec(new URL(request.url).pathname)?.[1];
  if (!name) return refuse(404);
  const found = await env.TILES.get(name);
  if (!found) return refuse(404);
  const headers = {
    ...SAFE,
    "Content-Type": "model/gltf-binary",
    "Cache-Control": "public, max-age=31536000, immutable",
    ETag: found.httpEtag,
  };
  if (request.headers.get("If-None-Match") === found.httpEtag) {
    await found.body?.cancel();
    return new Response(null, { status: 304, headers });
  }
  if (request.method === "HEAD") {
    await found.body?.cancel();
    return new Response(null, { headers: { ...headers, "Content-Length": String(found.size) } });
  }
  return new Response(found.body, { headers });
}
