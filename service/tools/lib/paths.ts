// Where service/ is on this machine, so a tool finds its files from any folder
// (docs/operations.md).

import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const SERVICE_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
