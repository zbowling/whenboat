// Signs the tokens Apple and Google ask for, with WebCrypto: ES256 for Apple's
// keys, RS256 for Google's OAuth endpoint. Whose keys they are:
// docs/operations.md "Route alert pushes" and "Store numbers".

const encoder = new TextEncoder();

export function base64url(data: string | Uint8Array): string {
  const bytes = typeof data === "string" ? encoder.encode(data) : data;
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** The DER bytes of a PEM private key (PKCS#8). `\n` typed as two characters, as in Google's JSON, is accepted. */
export function pemBytes(pem: string): Uint8Array<ArrayBuffer> {
  const body = pem
    .replace(/\\n/g, "\n")
    .replace(/-----[A-Z ]+-----/g, "")
    .replace(/\s+/g, "");
  const raw = atob(body);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

const ALGORITHMS = {
  ES256: { key: { name: "ECDSA", namedCurve: "P-256" }, sign: { name: "ECDSA", hash: "SHA-256" } },
  RS256: { key: { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, sign: { name: "RSASSA-PKCS1-v1_5" } },
} as const;

export async function signJwt(
  alg: keyof typeof ALGORITHMS,
  pem: string,
  header: Record<string, unknown>,
  claims: Record<string, unknown>,
): Promise<string> {
  const a = ALGORITHMS[alg];
  const key = await crypto.subtle.importKey("pkcs8", pemBytes(pem), a.key, false, ["sign"]);
  const input = `${base64url(JSON.stringify({ ...header, alg }))}.${base64url(JSON.stringify(claims))}`;
  const signature = await crypto.subtle.sign(a.sign, key, encoder.encode(input));
  return `${input}.${base64url(new Uint8Array(signature))}`;
}
