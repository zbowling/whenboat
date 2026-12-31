// Reads a request body or a download up to a size limit, and stops as soon as
// it is crossed. Used for the API's POST bodies (docs/api.md "Endpoints"), a
// feed's ZIP and 511's answers (docs/data-pipeline.md).

export class TooLargeError extends Error {}

/** Reads a body up to `maxBytes`, aborting as soon as the limit is crossed. */
export async function readBounded(
  body: ReadableStream<Uint8Array> | null,
  maxBytes: number,
  declaredLength?: string | null,
): Promise<Uint8Array> {
  if (declaredLength && Number(declaredLength) > maxBytes) {
    await body?.cancel();
    throw new TooLargeError(`body is ${declaredLength} bytes (limit ${maxBytes})`);
  }
  if (!body) return new Uint8Array(0);
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      throw new TooLargeError(`body exceeds ${maxBytes} bytes`);
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) {
    out.set(c, off);
    off += c.byteLength;
  }
  return out;
}
