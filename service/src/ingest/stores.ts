// The read of the app stores' reports, daily and when asked. Off for a store without its keys.
// Rules: docs/operations.md "Store numbers".

import { errorText } from "../lib/errors.ts";
import { googleAccount } from "../lib/google-auth.ts";
import { readApple } from "../lib/stores/apple.ts";
import { emptyDoc, STORES_KEY, type StoresDoc, type StoresRead, type StoreState } from "../lib/stores/doc.ts";
import { readGoogle } from "../lib/stores/google.ts";
import { getJSON, putJSON, type ObjectStore } from "../lib/store/types.ts";
import { localDate } from "../lib/time.ts";

/** Both stores' reports are by day in this zone. */
const ZONE = "America/Los_Angeles";

export interface StoresEnv {
  /** App Store Connect: a key with only the Sales and Reports role. */
  APPLE_REPORTS_KEY?: string;
  APPLE_REPORTS_KEY_ID?: string;
  APPLE_REPORTS_ISSUER?: string;
  APPLE_VENDOR_NUMBER?: string;
  /** Google Play: a service account's JSON with only "View app information and download bulk reports", and the reports' bucket. */
  PLAY_REPORTS_ACCOUNT?: string;
  PLAY_REPORTS_BUCKET?: string;
}

export async function readStores(
  store: ObjectStore,
  env: StoresEnv,
  opts: { now: () => number; fetch: typeof fetch; log: (m: string) => void },
): Promise<StoresRead> {
  const { APPLE_REPORTS_KEY, APPLE_REPORTS_KEY_ID, APPLE_REPORTS_ISSUER, APPLE_VENDOR_NUMBER } = env;
  const { PLAY_REPORTS_ACCOUNT, PLAY_REPORTS_BUCKET } = env;
  const now = opts.now();
  const today = localDate(now, ZONE);
  const doc = (await getJSON<StoresDoc>(store, STORES_KEY))?.value ?? emptyDoc();
  let ran = 0;
  let failed = 0;
  // One store's fault never costs the other's numbers, and keeps the days read so far.
  const read = async (name: string, state: StoreState, work: () => Promise<void>) => {
    ran++;
    try {
      await work();
      state.readAt = now;
      state.error = null;
    } catch (e) {
      failed++;
      state.error = errorText(e);
      opts.log(`store reports (${name}): ${state.error}`);
    }
  };
  if (APPLE_REPORTS_KEY && APPLE_REPORTS_KEY_ID && APPLE_REPORTS_ISSUER && APPLE_VENDOR_NUMBER) {
    const key = {
      privateKey: APPLE_REPORTS_KEY,
      keyId: APPLE_REPORTS_KEY_ID.trim(),
      issuer: APPLE_REPORTS_ISSUER.trim(),
      vendor: APPLE_VENDOR_NUMBER.trim(),
    };
    await read("Apple", doc.apple, () => readApple(opts.fetch, key, doc.apple.days, today, now));
  }
  if (PLAY_REPORTS_ACCOUNT && PLAY_REPORTS_BUCKET) {
    await read("Google", doc.google, async () => {
      const account = googleAccount(PLAY_REPORTS_ACCOUNT);
      doc.google.releases = await readGoogle(
        opts.fetch,
        account,
        PLAY_REPORTS_BUCKET.trim(),
        doc.google.days,
        today,
        now,
      );
    });
  }
  if (ran === 0) return "disabled";
  await putJSON(store, STORES_KEY, doc);
  return failed ? "failed" : "ok";
}
