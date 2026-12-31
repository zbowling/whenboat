// The dashboard's Worker. It runs only for /api/* (assets.run_worker_first in
// wrangler.admin.jsonc); the page is served straight from Static Assets.
// Rules: docs/platforms/admin.md.
import { handle, type AdminEnv } from "./proxy";

export default { fetch: (request: Request, env: AdminEnv) => handle(request, env) };
