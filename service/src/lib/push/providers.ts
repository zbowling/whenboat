// The two push providers: APNs for Apple, FCM topics for Android. Requests
// only, no storage: src/push keeps the signed tokens. A device token is never
// put in an error or a log line.

import { apnsPayload, APPS, fcmData, topicFor, type AppName, type PushJob } from "./message.ts";
import { signJwt } from "./jwt.ts";

export type ApnsEnvironment = "sandbox" | "production";
export interface ApnsKey {
  /** The .p8 file's text. */
  key: string;
  keyId: string;
  teamId: string;
}
export interface FcmAccount {
  projectId: string;
  clientEmail: string;
  privateKey: string;
}

const APNS_HOST: Record<ApnsEnvironment, string> = {
  sandbox: "https://api.sandbox.push.apple.com",
  production: "https://api.push.apple.com",
};

/**
 * - `ok`: accepted.
 * - `gone`: the token no longer works; forget it.
 * - `auth`: our provider token or key was refused.
 * - `retry`: busy or unreachable; try later.
 * - `refused`: the request itself is wrong; trying again won't help.
 */
export interface SendResult {
  outcome: "ok" | "gone" | "auth" | "retry" | "refused";
  /** The provider's reason code, safe to log. */
  reason: string;
}

const GONE = new Set(["Unregistered", "ExpiredToken", "BadDeviceToken", "DeviceTokenNotForTopic"]);

const failure = (e: unknown): SendResult => ({ outcome: "retry", reason: e instanceof Error ? e.name : "network" });

async function reasonOf(res: Response, pick: (body: unknown) => unknown): Promise<string> {
  try {
    const reason = pick(await res.json());
    if (typeof reason === "string" && /^[\w-]{1,64}$/.test(reason)) return reason;
  } catch {
    // No readable body: the status says enough.
  }
  return `HTTP ${res.status}`;
}

export const apnsToken = (k: ApnsKey, now: number): Promise<string> =>
  signJwt("ES256", k.key, { kid: k.keyId }, { iss: k.teamId, iat: Math.floor(now / 1000) });

export async function sendApns(
  fetcher: typeof fetch,
  environment: ApnsEnvironment,
  app: AppName,
  deviceToken: string,
  bearer: string,
  job: PushJob,
): Promise<SendResult> {
  let res: Response;
  try {
    res = await fetcher(`${APNS_HOST[environment]}/3/device/${deviceToken}`, {
      method: "POST",
      headers: {
        authorization: `bearer ${bearer}`,
        "apns-topic": APPS[app],
        "apns-push-type": "alert",
        "apns-priority": job.sound ? "10" : "5",
        "apns-expiration": String(Math.floor(job.expiresAt / 1000)),
        "apns-collapse-id": job.tag,
      },
      body: JSON.stringify(apnsPayload(job)),
    });
  } catch (e) {
    return failure(e);
  }
  if (res.status === 200) {
    await res.body?.cancel();
    return { outcome: "ok", reason: "ok" };
  }
  const reason = await reasonOf(res, (b) => (b as { reason?: unknown }).reason);
  if (res.status === 410 || GONE.has(reason)) return { outcome: "gone", reason };
  if (res.status === 403) return { outcome: "auth", reason };
  if (res.status === 429 || res.status >= 500) return { outcome: "retry", reason };
  return { outcome: "refused", reason };
}

/** Exchanges the service account for an access token, good for an hour. */
export async function fcmToken(fetcher: typeof fetch, a: FcmAccount, now: number): Promise<string> {
  const iat = Math.floor(now / 1000);
  const aud = "https://oauth2.googleapis.com/token";
  const assertion = await signJwt(
    "RS256",
    a.privateKey,
    { typ: "JWT" },
    { iss: a.clientEmail, scope: "https://www.googleapis.com/auth/firebase.messaging", aud, iat, exp: iat + 3600 },
  );
  const res = await fetcher(aud, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }).toString(),
  });
  if (!res.ok) throw new Error(`FCM sign-in: ${await reasonOf(res, (b) => (b as { error?: unknown }).error)}`);
  const answer: unknown = await res.json();
  const token = (answer as { access_token?: unknown }).access_token;
  if (typeof token !== "string" || token === "") throw new Error("FCM sign-in: no access token");
  return token;
}

/** One data message to everyone subscribed to a route's topic. */
export async function sendFcm(
  fetcher: typeof fetch,
  projectId: string,
  bearer: string,
  environment: string,
  route: string,
  job: PushJob,
  now: number,
): Promise<SendResult> {
  let res: Response;
  try {
    res = await fetcher(`https://fcm.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/messages:send`, {
      method: "POST",
      headers: { authorization: `Bearer ${bearer}`, "content-type": "application/json" },
      body: JSON.stringify({
        message: {
          topic: topicFor(environment, job.region, route),
          data: fcmData(job),
          android: {
            priority: job.sound ? "HIGH" : "NORMAL",
            ttl: `${Math.max(0, Math.floor((job.expiresAt - now) / 1000))}s`,
          },
        },
      }),
    });
  } catch (e) {
    return failure(e);
  }
  if (res.ok) {
    await res.body?.cancel();
    return { outcome: "ok", reason: "ok" };
  }
  const reason = await reasonOf(res, (b) => (b as { error?: { status?: unknown } }).error?.status);
  if (res.status === 401 || res.status === 403) return { outcome: "auth", reason };
  if (res.status === 429 || res.status >= 500) return { outcome: "retry", reason };
  return { outcome: "refused", reason };
}
