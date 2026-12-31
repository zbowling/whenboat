// ObjectStore over R2's S3-compatible API, for publishing from outside
// Cloudflare (GitHub Actions) with a bucket-scoped access key.
// Conditional writes use If-Match / If-None-Match on PutObject (412 → null).
// Why it runs there: docs/data-pipeline.md "Where the static import runs".

import { amzDate, sha256HexOf, signV4, uriEncode } from "./sigv4.ts";
import type { DeleteOptions, ObjectInfo, ObjectStore, PutOptions, StoredObject } from "./types.ts";

export interface S3Config {
  /** e.g. https://<account-id>.r2.cloudflarestorage.com */
  endpoint: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  region?: string;
  fetch?: typeof fetch;
  now?: () => number;
}

const encoder = new TextEncoder();
const unquote = (etag: string | null) => (etag ?? "").replace(/^W\//, "").replace(/"/g, "");

function xmlValues(xml: string, tag: string): string[] {
  const out: string[] = [];
  const re = new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, "g");
  for (let m = re.exec(xml); m; m = re.exec(xml)) out.push(m[1] ?? "");
  return out;
}

const xmlDecode = (s: string) =>
  s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");

export class S3Error extends Error {}

export class S3Store implements ObjectStore {
  readonly cfg: S3Config;

  constructor(cfg: S3Config) {
    this.cfg = cfg;
  }

  private async request(
    method: string,
    key: string | null,
    opts: { query?: Record<string, string>; body?: Uint8Array; headers?: Record<string, string> } = {},
  ): Promise<Response> {
    const base = this.cfg.endpoint.replace(/\/+$/, "");
    const url = new URL(
      `${base}/${uriEncode(this.cfg.bucket, false)}${key === null ? "" : `/${uriEncode(key, true)}`}`,
    );
    for (const [k, v] of Object.entries(opts.query ?? {})) url.searchParams.set(k, v);
    const payloadHash = await sha256HexOf(opts.body ?? new Uint8Array(0));
    const date = amzDate((this.cfg.now ?? Date.now)());
    const headers: Record<string, string> = {
      host: url.host,
      "x-amz-content-sha256": payloadHash,
      "x-amz-date": date,
      ...opts.headers,
    };
    const authorization = await signV4({
      method,
      url,
      headers,
      payloadHash,
      accessKeyId: this.cfg.accessKeyId,
      secretAccessKey: this.cfg.secretAccessKey,
      region: this.cfg.region ?? "auto",
      service: "s3",
      amzDate: date,
    });
    // fetch sets Host itself; it is only part of the signature.
    const sendHeaders = Object.fromEntries(Object.entries(headers).filter(([k]) => k !== "host"));
    return (this.cfg.fetch ?? fetch)(url, {
      method,
      headers: { ...sendHeaders, authorization },
      ...(opts.body ? { body: opts.body as Uint8Array<ArrayBuffer> } : {}),
    });
  }

  private async fail(res: Response, what: string): Promise<never> {
    const text = (await res.text()).slice(0, 300);
    throw new S3Error(`S3 ${what} failed: HTTP ${res.status} ${xmlValues(text, "Code")[0] ?? ""}`.trim());
  }

  async get(key: string): Promise<StoredObject | null> {
    const res = await this.request("GET", key);
    if (res.status === 404) return null;
    if (!res.ok) return this.fail(res, `GET ${key}`);
    return {
      body: new Uint8Array(await res.arrayBuffer()),
      etag: unquote(res.headers.get("ETag")),
      uploaded: Date.parse(res.headers.get("Last-Modified") ?? "") || 0,
    };
  }

  async head(key: string): Promise<ObjectInfo | null> {
    const res = await this.request("HEAD", key);
    if (res.status === 404) return null;
    if (!res.ok) return this.fail(res, `HEAD ${key}`);
    return {
      etag: unquote(res.headers.get("ETag")),
      uploaded: Date.parse(res.headers.get("Last-Modified") ?? "") || 0,
    };
  }

  async put(key: string, body: string | Uint8Array, opts: PutOptions = {}): Promise<string | null> {
    const bytes = typeof body === "string" ? encoder.encode(body) : body;
    const headers: Record<string, string> = { "content-type": opts.contentType ?? "application/octet-stream" };
    if (opts.ifMatch !== undefined) headers["if-match"] = `"${opts.ifMatch}"`;
    if (opts.ifNoneMatch === "*") headers["if-none-match"] = "*";
    const res = await this.request("PUT", key, { body: bytes, headers });
    if (res.status === 412) {
      await res.body?.cancel();
      return null;
    }
    if (!res.ok) return this.fail(res, `PUT ${key}`);
    await res.body?.cancel();
    return unquote(res.headers.get("ETag"));
  }

  /** Unconditional: R2's S3 API isn't relied on to honor If-Match on DeleteObject, so no deleteIfUnchanged. */
  async delete(keys: string[], opts: DeleteOptions = {}): Promise<void> {
    for (const key of keys) {
      if (opts.proceed && !opts.proceed()) return;
      const res = await this.request("DELETE", key);
      if (!res.ok && res.status !== 404) await this.fail(res, `DELETE ${key}`);
      else await res.body?.cancel();
    }
  }

  async list(prefix: string): Promise<(ObjectInfo & { key: string })[]> {
    const out: (ObjectInfo & { key: string })[] = [];
    let token: string | null = null;
    do {
      const query: Record<string, string> = { "list-type": "2", prefix };
      if (token) query["continuation-token"] = token;
      const res = await this.request("GET", null, { query });
      if (!res.ok) await this.fail(res, `LIST ${prefix}`);
      const xml = await res.text();
      for (const c of xmlValues(xml, "Contents")) {
        out.push({
          key: xmlDecode(xmlValues(c, "Key")[0] ?? ""),
          etag: unquote(xmlDecode(xmlValues(c, "ETag")[0] ?? "")),
          uploaded: Date.parse(xmlValues(c, "LastModified")[0] ?? "") || 0,
        });
      }
      token =
        xmlValues(xml, "IsTruncated")[0] === "true"
          ? xmlDecode(xmlValues(xml, "NextContinuationToken")[0] ?? "") || null
          : null;
    } while (token);
    return out;
  }
}
