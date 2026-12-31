// Reads the terminals for the route pickers in the static HTML, at build time.
// Tries the live API (PUBLIC_API_BASE) briefly; falls back to the committed
// src/data/sfbay-terminals.json so builds work offline and in CI. Either way
// the list is in the pickers' order, by display name (`byName`).
// Rules: docs/platforms/web.md, "How the board works".

import fallback from "../../data/sfbay-terminals.json";
import { API_BASE, REGION } from "../config";
import type { TerminalCatalog } from "../client/contract";
import { byName } from "../client/route";

export interface PickerTerminal {
  id: string;
  name: string;
  shortName: string;
}

let memo: Promise<{ terminals: PickerTerminal[]; source: "api" | "fallback" }> | null = null;

export function loadTerminals() {
  memo ??= (async () => {
    try {
      const res = await fetch(`${API_BASE}/v1/regions/${REGION}/terminals`, { signal: AbortSignal.timeout(1500) });
      if (res.ok) {
        const cat = (await res.json()) as TerminalCatalog;
        if (Array.isArray(cat.terminals) && cat.terminals.length > 0) {
          console.log(`[whenboat] route pickers: ${cat.terminals.length} terminals from ${API_BASE}`);
          return {
            terminals: byName(cat.terminals.map(({ id, name, shortName }) => ({ id, name, shortName }))),
            source: "api" as const,
          };
        }
      }
    } catch {
      /* unreachable at build time: use the committed list */
    }
    console.log(`[whenboat] route pickers: committed fallback (src/data/sfbay-terminals.json)`);
    return { terminals: byName(fallback.terminals), source: "fallback" as const };
  })();
  return memo;
}
