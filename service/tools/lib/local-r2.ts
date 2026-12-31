// The R2 bucket `wrangler dev` uses locally, opened through getPlatformProxy
// with the same persistence directory (.wrangler/state/v3).
// How it is seeded: docs/operations.md "Local preview".

import { join } from "node:path";
import { getPlatformProxy } from "wrangler";
import { R2Store, type R2BucketLike } from "../../src/lib/store/r2.ts";
import { SERVICE_ROOT } from "./paths.ts";

export async function localR2(): Promise<{ store: R2Store; close: () => Promise<void> }> {
  const proxy = await getPlatformProxy<{ DATA: R2BucketLike }>({
    configPath: join(SERVICE_ROOT, "wrangler.api.jsonc"),
    persist: { path: join(SERVICE_ROOT, ".wrangler", "state", "v3") },
    remoteBindings: false,
  });
  return { store: new R2Store(proxy.env.DATA), close: () => proxy.dispose() };
}
