// whenboat.app's Worker. It runs only for /tiles/* (assets.run_worker_first in
// wrangler.jsonc); everything else is served straight from Static Assets.
import { handle, type TilesEnv } from "./tiles";

export default { fetch: (request: Request, env: TilesEnv) => handle(request, env) };
