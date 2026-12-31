// whenboat.app's Worker, which serves the 3D map's closest tiles. It runs only for /tiles/* (assets.run_worker_first in
// wrangler.jsonc); everything else is served straight from Static Assets.
// Rules: docs/platforms/web.md, "Domains and deployment".
import { handle, type TilesEnv } from "./tiles";

export default { fetch: (request: Request, env: TilesEnv) => handle(request, env) };
