// SHA-256 in hex, for version ids and stored copies (docs/data-pipeline.md
// "Versions are content-derived"), and the API's ETags (docs/api.md "Caching
// and validators").

const encoder = new TextEncoder();

const toHex = (buf: ArrayBuffer) => Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");

export async function sha256Hex(data: string | Uint8Array): Promise<string> {
  const bytes = typeof data === "string" ? encoder.encode(data) : data;
  return toHex(await crypto.subtle.digest("SHA-256", bytes));
}

/** Strong ETag for a response body: quoted, first 128 bits of SHA-256 in hex. */
export async function etagFor(body: string): Promise<string> {
  return `"${(await sha256Hex(body)).slice(0, 32)}"`;
}
