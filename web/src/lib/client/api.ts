// Network access to the WhenBoat public API (read-only, no credentials).
// Conditional requests use the ETag we stored; If-None-Match is not a
// CORS-safelisted header, so if the API's preflight rejects it we fall back
// to plain GETs for the rest of the session rather than going dark.
// Rules: docs/api.md, "Caching and validators".

export type Fetched<T> =
  | { kind: "ok"; body: T; etag: string | null }
  | { kind: "notModified" }
  | { kind: "missing"; code: string | null } // 404 (incl. not_covered)
  | { kind: "error"; status: number; retryAfter: string | null }; // Retry-After as sent (every service 503 has one)

let conditionalAllowed = true;

export async function getJSON<T>(url: string, etag: string | null = null, timeoutMs = 15_000): Promise<Fetched<T>> {
  const attempt = async (conditional: boolean) => {
    const headers: Record<string, string> = { accept: "application/json" };
    if (conditional && etag) headers["if-none-match"] = etag;
    return fetch(url, {
      headers,
      credentials: "omit",
      referrerPolicy: "no-referrer",
      signal: AbortSignal.timeout(timeoutMs),
    });
  };
  let res: Response;
  const conditional = conditionalAllowed && etag !== null;
  try {
    res = await attempt(conditional);
  } catch (err) {
    if (!conditional || !navigator.onLine) throw err;
    conditionalAllowed = false; // preflight refused If-None-Match
    res = await attempt(false);
  }
  if (res.status === 304) return { kind: "notModified" };
  if (res.status === 404) {
    const body = (await res.json().catch(() => null)) as { error?: { code?: string } } | null;
    return { kind: "missing", code: body?.error?.code ?? null };
  }
  if (!res.ok) return { kind: "error", status: res.status, retryAfter: res.headers.get("retry-after") };
  return { kind: "ok", body: (await res.json()) as T, etag: res.headers.get("etag") };
}

/** Resolve an API link (absolute path or URL) against the API base. */
export const apiUrl = (base: string, link: string) => new URL(link, `${base}/`).toString();
