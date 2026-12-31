// Signs a service account in to Google, for Android's pushes and Google Play's
// reports (docs/operations.md "Route alert pushes", "Store numbers").
import { signJwt } from "./jwt.ts";

export interface GoogleAccount {
  clientEmail: string;
  privateKey: string;
}

/** The parts of a service account's JSON key that sign it in. Its own text never reaches a message. */
export function googleAccount(json: string): GoogleAccount {
  const { client_email: clientEmail, private_key: privateKey } = parsed(json);
  if (typeof clientEmail !== "string" || typeof privateKey !== "string")
    throw new Error("the service account isn't a Google key in JSON");
  return { clientEmail, privateKey };
}

function parsed(json: string): Record<string, unknown> {
  try {
    return (JSON.parse(json) as Record<string, unknown> | null) ?? {};
  } catch {
    return {};
  }
}

/** Google's answer when an account asks for a token good for an hour. `scope` holds one or more, separated by spaces. */
export async function askGoogleToken(
  fetcher: typeof fetch,
  a: GoogleAccount,
  scope: string,
  now: number,
): Promise<Response> {
  const iat = Math.floor(now / 1000);
  const aud = "https://oauth2.googleapis.com/token";
  const assertion = await signJwt(
    "RS256",
    a.privateKey,
    { typ: "JWT" },
    { iss: a.clientEmail, scope, aud, iat, exp: iat + 3600 },
  );
  return fetcher(aud, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }).toString(),
  });
}
